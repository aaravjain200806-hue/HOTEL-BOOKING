import { and, desc, eq, gte, inArray, isNull, lte, or } from "drizzle-orm";
import {
  db,
  commissionRules,
  coupons,
  couponRedemptions,
  platformSettings,
  rateCalendar,
  ratePlans,
  roomTypes,
} from "@/server/db";
import { PLATFORM_TAX_DEFAULTS } from "@/lib/constants/catalog";
import { enumerateStayNights, isWeekendStayDate } from "@/lib/utils/dates";
import { roundPercentageMinor } from "@/lib/utils/money";
import { AppError } from "@/server/security/errors";

export interface TaxConfig {
  lowTierMaxNightlyInrMinor: number;
  midTierMaxNightlyInrMinor: number;
  midTierGstBasisPoints: number;
  highTierGstBasisPoints: number;
  mandatoryFeePerNightMinor: number;
}

export async function getPlatformTaxConfig(): Promise<TaxConfig> {
  const [row] = await db
    .select()
    .from(platformSettings)
    .where(eq(platformSettings.key, "tax_settings"))
    .limit(1);

  const v = (row?.valueJson ?? {}) as Partial<TaxConfig>;
  return {
    lowTierMaxNightlyInrMinor:
      v.lowTierMaxNightlyInrMinor ?? PLATFORM_TAX_DEFAULTS.lowTierMaxNightlyInrMinor,
    midTierMaxNightlyInrMinor:
      v.midTierMaxNightlyInrMinor ?? PLATFORM_TAX_DEFAULTS.midTierMaxNightlyInrMinor,
    midTierGstBasisPoints:
      v.midTierGstBasisPoints ?? PLATFORM_TAX_DEFAULTS.midTierGstBasisPoints,
    highTierGstBasisPoints:
      v.highTierGstBasisPoints ?? PLATFORM_TAX_DEFAULTS.highTierGstBasisPoints,
    mandatoryFeePerNightMinor: v.mandatoryFeePerNightMinor ?? 0,
  };
}

export function computeNightlyGstMinor(
  unitNightlyRateMinor: number,
  taxConfig: TaxConfig
): { taxMinor: number; effectiveBasisPoints: number } {
  if (unitNightlyRateMinor <= taxConfig.lowTierMaxNightlyInrMinor) {
    return { taxMinor: 0, effectiveBasisPoints: 0 };
  }
  if (unitNightlyRateMinor <= taxConfig.midTierMaxNightlyInrMinor) {
    return {
      taxMinor: roundPercentageMinor(unitNightlyRateMinor, taxConfig.midTierGstBasisPoints),
      effectiveBasisPoints: taxConfig.midTierGstBasisPoints,
    };
  }
  return {
    taxMinor: roundPercentageMinor(unitNightlyRateMinor, taxConfig.highTierGstBasisPoints),
    effectiveBasisPoints: taxConfig.highTierGstBasisPoints,
  };
}

export interface QuotedStayBreakdown {
  nightlyBreakdown: Array<{ stayDate: string; unitPriceMinor: number; taxMinor: number }>;
  roomSubtotalMinor: number;
  taxesMinor: number;
  mandatoryChargesMinor: number;
  totalBeforeDiscountMinor: number;
  effectiveGstPercent: number;
}

export async function calculateStayQuote(params: {
  roomTypeId: string;
  ratePlanId: string;
  checkIn: string;
  checkOut: string;
  roomsCount: number;
}): Promise<QuotedStayBreakdown> {
  const [room] = await db
    .select()
    .from(roomTypes)
    .where(and(eq(roomTypes.id, params.roomTypeId), isNull(roomTypes.deletedAt)))
    .limit(1);

  if (!room || !room.isActive) {
    throw new AppError("Selected room category is unavailable.", 404, "ROOM_NOT_FOUND");
  }

  const [plan] = await db
    .select()
    .from(ratePlans)
    .where(
      and(
        eq(ratePlans.id, params.ratePlanId),
        eq(ratePlans.roomTypeId, params.roomTypeId),
        eq(ratePlans.isActive, true)
      )
    )
    .limit(1);

  if (!plan) {
    throw new AppError("Selected rate plan is unavailable.", 404, "RATE_PLAN_NOT_FOUND");
  }

  const nights = enumerateStayNights(params.checkIn, params.checkOut);
  const calendarOverrides = await db
    .select()
    .from(rateCalendar)
    .where(
      and(
        eq(rateCalendar.roomTypeId, params.roomTypeId),
        eq(rateCalendar.ratePlanId, params.ratePlanId),
        inArray(rateCalendar.stayDate, nights)
      )
    );

  const overrideMap = new Map(calendarOverrides.map((c) => [c.stayDate, c]));
  const taxConfig = await getPlatformTaxConfig();

  const nightlyBreakdown: Array<{
    stayDate: string;
    unitPriceMinor: number;
    taxMinor: number;
  }> = [];

  let roomSubtotalMinor = 0;
  let taxesMinor = 0;
  let lastGstBasisPoints = 0;

  for (const stayDate of nights) {
    const override = overrideMap.get(stayDate);
    let unitPriceMinor: number;

    if (override) {
      unitPriceMinor = override.priceMinor;
    } else {
      const base =
        isWeekendStayDate(stayDate) && room.weekendPriceMinor
          ? room.weekendPriceMinor
          : room.basePriceMinor;
      const modified =
        base +
        roundPercentageMinor(base, plan.priceModifierBasisPoints) +
        plan.fixedAdjustmentMinor;
      unitPriceMinor = Math.max(10_000, modified);
    }

    const { taxMinor: unitTaxMinor, effectiveBasisPoints } = computeNightlyGstMinor(
      unitPriceMinor,
      taxConfig
    );
    lastGstBasisPoints = effectiveBasisPoints;

    const nightSubtotal = unitPriceMinor * params.roomsCount;
    const nightTax = unitTaxMinor * params.roomsCount;
    roomSubtotalMinor += nightSubtotal;
    taxesMinor += nightTax;

    nightlyBreakdown.push({
      stayDate,
      unitPriceMinor,
      taxMinor: unitTaxMinor,
    });
  }

  const mandatoryChargesMinor =
    taxConfig.mandatoryFeePerNightMinor * nights.length * params.roomsCount;

  return {
    nightlyBreakdown,
    roomSubtotalMinor,
    taxesMinor,
    mandatoryChargesMinor,
    totalBeforeDiscountMinor: roomSubtotalMinor + taxesMinor + mandatoryChargesMinor,
    effectiveGstPercent: Number((lastGstBasisPoints / 100).toFixed(2)),
  };
}

export async function validateAndCalculateCoupon(params: {
  code: string;
  propertyId: string;
  subtotalMinor: number;
  userId?: string | null;
}): Promise<{ couponId: string; code: string; title: string; discountMinor: number }> {
  const normalized = params.code.trim().toUpperCase();
  const [coupon] = await db
    .select()
    .from(coupons)
    .where(and(eq(coupons.code, normalized), eq(coupons.isActive, true)))
    .limit(1);

  if (!coupon) {
    throw new AppError("Coupon code is invalid or inactive.", 400, "COUPON_INVALID");
  }

  const now = new Date();
  if (now < coupon.startsAt || now > coupon.expiresAt) {
    throw new AppError("This coupon is not currently valid.", 400, "COUPON_EXPIRED");
  }

  if (coupon.eligiblePropertyId && coupon.eligiblePropertyId !== params.propertyId) {
    throw new AppError(
      "This coupon is not valid for the selected property.",
      400,
      "COUPON_PROPERTY_INELIGIBLE"
    );
  }

  if (params.subtotalMinor < coupon.minBookingMinor) {
    throw new AppError(
      `Minimum booking value for this coupon is ₹${Math.round(coupon.minBookingMinor / 100).toLocaleString("en-IN")}.`,
      400,
      "COUPON_MIN_NOT_MET"
    );
  }

  if (coupon.usageLimitTotal !== null && coupon.timesUsed >= coupon.usageLimitTotal) {
    throw new AppError("Coupon redemption quota has been reached.", 400, "COUPON_EXHAUSTED");
  }

  if (params.userId) {
    const userRedemptions = await db
      .select({ id: couponRedemptions.id })
      .from(couponRedemptions)
      .where(
        and(
          eq(couponRedemptions.couponId, coupon.id),
          eq(couponRedemptions.userId, params.userId)
        )
      );
    if (userRedemptions.length >= coupon.usageLimitPerUser) {
      throw new AppError(
        "You have already used this coupon the maximum number of times.",
        400,
        "COUPON_USER_LIMIT"
      );
    }
  }

  let discountMinor =
    coupon.discountType === "PERCENTAGE"
      ? Math.round((params.subtotalMinor * coupon.discountValue) / 100)
      : coupon.discountValue;

  if (coupon.maxDiscountMinor !== null) {
    discountMinor = Math.min(discountMinor, coupon.maxDiscountMinor);
  }
  discountMinor = Math.min(discountMinor, params.subtotalMinor);

  return {
    couponId: coupon.id,
    code: coupon.code,
    title: coupon.title,
    discountMinor,
  };
}

export async function calculatePartnerCommissionMinor(params: {
  partnerId: string;
  propertyId: string;
  grossBookingMinor: number;
  stayDate: string;
}): Promise<{ commissionMinor: number; ruleName: string }> {
  const rules = await db
    .select()
    .from(commissionRules)
    .where(
      and(
        eq(commissionRules.isActive, true),
        lte(commissionRules.effectiveFrom, params.stayDate),
        or(
          isNull(commissionRules.effectiveTo),
          gte(commissionRules.effectiveTo, params.stayDate)
        )
      )
    )
    .orderBy(desc(commissionRules.createdAt));

  const priority =
    rules.find(
      (r) => r.scope === "PROMOTIONAL" && (r.propertyId === params.propertyId || !r.propertyId)
    ) ??
    rules.find((r) => r.scope === "PROPERTY" && r.propertyId === params.propertyId) ??
    rules.find((r) => r.scope === "PARTNER" && r.partnerId === params.partnerId) ??
    rules.find((r) => r.scope === "GLOBAL_DEFAULT");

  if (!priority) {
    const fallback = roundPercentageMinor(
      params.grossBookingMinor,
      PLATFORM_TAX_DEFAULTS.defaultPartnerCommissionBasisPoints
    );
    return { commissionMinor: fallback, ruleName: "Standard Marketplace 15%" };
  }

  const commissionMinor =
    priority.ruleType === "FIXED"
      ? Math.min(priority.fixedMinor, params.grossBookingMinor)
      : roundPercentageMinor(params.grossBookingMinor, priority.basisPoints);

  return { commissionMinor, ruleName: priority.name };
}
