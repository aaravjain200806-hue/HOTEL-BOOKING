import crypto from "node:crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import {
  db,
  DbTransaction,
  bookingPolicySnapshots,
  couponRedemptions,
  coupons,
  customers,
  inventoryHolds,
  invoices,
  partners,
  partnerUsers,
  payments,
  paymentWebhookEvents,
  properties,
  ratePlans,
  refunds,
  reservationGuests,
  reservationModifications,
  reservationRooms,
  reservations,
  roomTypes,
} from "@/server/db";
import { CANCELLATION_POLICIES } from "@/lib/constants/catalog";
import { enumerateStayNights, nightsBetween, parseIsoDate } from "@/lib/utils/dates";
import { generateBookingReference } from "@/lib/utils/geo";
import { AppError } from "@/server/security/errors";
import { recordAuditLog } from "@/server/security/audit";
import { getActivePaymentAdapter, PaymentProviderName } from "@/server/integrations/payments";
import { dispatchNotification } from "@/server/integrations/notifications";
import {
  calculatePartnerCommissionMinor,
  calculateStayQuote,
  getPlatformTaxConfig,
  validateAndCalculateCoupon,
} from "@/server/services/pricing.service";
import { releaseExpiredHoldsTx, validateRoomOccupancy } from "@/server/services/availability.service";

function getCancellationPolicyMeta(code: string) {
  return (
    CANCELLATION_POLICIES.find((p) => p.code === code) ?? CANCELLATION_POLICIES[0]
  );
}

function computeFreeCancelDeadline(checkInDate: string, checkInTime: string, hoursBefore: number): Date | null {
  if (hoursBefore <= 0) return null;
  const checkInUtc = parseIsoDate(checkInDate);
  const [hh, mm] = checkInTime.split(":").map(Number);
  // IST offset +05:30 approximation to UTC for deterministic deadline calculation
  const localMs =
    checkInUtc.getTime() + ((hh || 14) * 60 + (mm || 0) - 330) * 60_000;
  return new Date(localMs - hoursBefore * 3_600_000);
}

async function notifyPartnerUsersForProperty(
  partnerId: string,
  eventType: string,
  subject: string,
  bodyText: string,
  metadata?: Record<string, unknown>
) {
  const members = await db
    .select({ userId: partnerUsers.userId })
    .from(partnerUsers)
    .where(and(eq(partnerUsers.partnerId, partnerId), eq(partnerUsers.isActive, true)));

  for (const m of members) {
    await dispatchNotification({
      userId: m.userId,
      channel: "EMAIL",
      eventType,
      subject,
      bodyText,
      isTransactional: true,
      metadata,
    });
  }
}

export async function initiateCheckoutFromHold(input: {
  holdId: string;
  userId?: string | null;
  customerId?: string | null;
  couponCode?: string | null;
  paymentMethod: "UPI" | "UPI_QR" | "CARD" | "NET_BANKING" | "WALLET" | "PAY_AT_PROPERTY";
  guestFullName: string;
  guestEmail: string;
  guestPhone: string;
  specialRequests?: string;
  additionalGuests?: Array<{ fullName: string; isChild: boolean; age?: number }>;
  idempotencyKey: string;
  ipAddress?: string | null;
}) {
  // Check idempotency first
  const [existingRes] = await db
    .select()
    .from(reservations)
    .where(eq(reservations.idempotencyKey, input.idempotencyKey))
    .limit(1);

  if (existingRes) {
    const [existingPay] = await db
      .select()
      .from(payments)
      .where(eq(payments.reservationId, existingRes.id))
      .limit(1);
    return {
      reservation: existingRes,
      payment: existingPay ?? null,
      checkoutOptions: existingPay
        ? {
            mode: existingPay.provider === "RAZORPAY" ? ("razorpay" as const) : ("sandbox" as const),
            orderId: existingPay.providerOrderId,
            amountMinor: existingPay.amountMinor,
            currencyCode: existingPay.currencyCode,
            notice:
              existingPay.provider === "SANDBOX"
                ? "Sandbox payment order restored from idempotent request."
                : "Razorpay order restored.",
          }
        : null,
    };
  }

  const [hold] = await db
    .select()
    .from(inventoryHolds)
    .where(eq(inventoryHolds.id, input.holdId))
    .limit(1);

  if (!hold) {
    throw new AppError("Inventory hold not found.", 404, "HOLD_NOT_FOUND");
  }
  if (hold.status !== "ACTIVE" || hold.expiresAt <= new Date()) {
    throw new AppError(
      "Your room hold has expired. Please re-verify availability to continue.",
      409,
      "HOLD_EXPIRED"
    );
  }

  const [prop] = await db
    .select()
    .from(properties)
    .where(eq(properties.id, hold.propertyId))
    .limit(1);
  if (!prop || prop.status !== "APPROVED" || !prop.isVerified) {
    throw new AppError("Property is unavailable for booking.", 400, "PROPERTY_UNAVAILABLE");
  }

  const [partner] = await db
    .select()
    .from(partners)
    .where(eq(partners.id, prop.partnerId))
    .limit(1);

  const [room] = await db
    .select()
    .from(roomTypes)
    .where(eq(roomTypes.id, hold.roomTypeId))
    .limit(1);

  const [plan] = await db
    .select()
    .from(ratePlans)
    .where(eq(ratePlans.id, hold.ratePlanId))
    .limit(1);

  if (!partner || !room || !plan) {
    throw new AppError("Property room configuration unavailable.", 404, "CONFIG_NOT_FOUND");
  }

  const isPayAtProperty = input.paymentMethod === "PAY_AT_PROPERTY";
  if (isPayAtProperty && (!prop.payAtPropertyEnabled || !plan.isPayAtProperty)) {
    throw new AppError(
      "Pay at property is not supported for this room rate.",
      400,
      "PAY_AT_PROPERTY_UNSUPPORTED"
    );
  }

  // Re-calculate server-side pricing directly from DB rules
  const quote = await calculateStayQuote({
    roomTypeId: hold.roomTypeId,
    ratePlanId: hold.ratePlanId,
    checkIn: hold.checkIn,
    checkOut: hold.checkOut,
    roomsCount: hold.roomsCount,
  });

  let couponId: string | null = null;
  let discountMinor = 0;
  if (input.couponCode && input.couponCode.trim()) {
    const couponEval = await validateAndCalculateCoupon({
      code: input.couponCode,
      propertyId: prop.id,
      subtotalMinor: quote.roomSubtotalMinor,
      userId: input.userId,
    });
    couponId = couponEval.couponId;
    discountMinor = couponEval.discountMinor;
  }

  const totalPayableMinor = Math.max(
    0,
    quote.roomSubtotalMinor + quote.taxesMinor + quote.mandatoryChargesMinor - discountMinor
  );

  const commission = await calculatePartnerCommissionMinor({
    partnerId: prop.partnerId,
    propertyId: prop.id,
    grossBookingMinor: quote.roomSubtotalMinor - discountMinor,
    stayDate: hold.checkIn,
  });

  const netPartnerSettlementMinor = Math.max(
    0,
    totalPayableMinor - commission.commissionMinor
  );

  // Ensure customer record exists if guest checkout
  let resolvedCustomerId = input.customerId ?? null;
  if (!resolvedCustomerId) {
    const [cust] = await db
      .insert(customers)
      .values({
        userId: input.userId ?? null,
        fullName: input.guestFullName.trim(),
        email: input.guestEmail.trim().toLowerCase(),
        phone: input.guestPhone.trim(),
      })
      .onConflictDoNothing()
      .returning({ id: customers.id });
    if (cust) resolvedCustomerId = cust.id;
  }

  const policyMeta = getCancellationPolicyMeta(plan.cancellationPolicyCode);
  const freeCancelDeadlineAt = computeFreeCancelDeadline(
    hold.checkIn,
    prop.checkInTime,
    policyMeta.freeCancelHoursBeforeCheckIn
  );
  const bookingReference = generateBookingReference("MS");
  const nights = enumerateStayNights(hold.checkIn, hold.checkOut);
  const dateArraySql = sql.raw(`ARRAY[${nights.map((d) => `'${d}'::date`).join(",")}]`);

  const created = await db.transaction(async (tx) => {
    const lockedHolds = await tx.execute<{
      id: string;
      status: string;
      expires_at: Date;
    }>(sql`
      SELECT id, status, expires_at
      FROM inventory_holds
      WHERE id = ${hold.id}
      FOR UPDATE
    `);

    const lockedHold = lockedHolds.rows[0];
    if (!lockedHold || lockedHold.status !== "ACTIVE" || new Date(lockedHold.expires_at) <= new Date()) {
      throw new AppError("Your room hold expired before checkout.", 409, "HOLD_EXPIRED");
    }

    const [reservation] = await tx
      .insert(reservations)
      .values({
        bookingReference,
        idempotencyKey: input.idempotencyKey,
        customerId: resolvedCustomerId,
        userId: input.userId ?? null,
        partnerId: prop.partnerId,
        propertyId: prop.id,
        holdId: hold.id,
        status: isPayAtProperty ? "CONFIRMED" : "PENDING_PAYMENT",
        paymentMode: isPayAtProperty ? "PAY_AT_PROPERTY" : "ONLINE",
        guestFullName: input.guestFullName.trim(),
        guestEmail: input.guestEmail.trim().toLowerCase(),
        guestPhone: input.guestPhone.trim(),
        specialRequests: input.specialRequests?.trim() || "",
        checkIn: hold.checkIn,
        checkOut: hold.checkOut,
        nightsCount: hold.nightsCount,
        roomsCount: hold.roomsCount,
        adultsCount: hold.adultsCount,
        childrenCount: hold.childrenCount,
        childAgesJson: hold.childAgesJson,
        currencyCode: prop.currencyCode,
        roomSubtotalMinor: quote.roomSubtotalMinor,
        taxesMinor: quote.taxesMinor,
        mandatoryChargesMinor: quote.mandatoryChargesMinor,
        discountMinor,
        totalPayableMinor,
        commissionMinor: commission.commissionMinor,
        netPartnerSettlementMinor,
        couponId,
      })
      .returning();

    await tx.insert(reservationRooms).values({
      reservationId: reservation.id,
      roomTypeId: room.id,
      ratePlanId: plan.id,
      roomTypeName: room.name,
      ratePlanName: plan.name,
      roomsCount: hold.roomsCount,
      nightlyBreakdownJson: quote.nightlyBreakdown,
      subtotalMinor: quote.roomSubtotalMinor,
    });

    const guestRows = [
      {
        reservationId: reservation.id,
        fullName: input.guestFullName.trim(),
        isPrimary: true,
        isChild: false,
        age: null,
      },
      ...(input.additionalGuests ?? []).map((g) => ({
        reservationId: reservation.id,
        fullName: g.fullName.trim(),
        isPrimary: false,
        isChild: g.isChild,
        age: g.age ?? null,
      })),
    ];
    await tx.insert(reservationGuests).values(guestRows);

    await tx.insert(bookingPolicySnapshots).values({
      reservationId: reservation.id,
      cancellationPolicyCode: plan.cancellationPolicyCode,
      cancellationPolicyText: policyMeta.description,
      freeCancelDeadlineAt,
      checkInTime: prop.checkInTime,
      checkOutTime: prop.checkOutTime,
      mealPlanCode: plan.mealPlanCode,
      childPolicy: prop.childPolicy,
      petPolicy: prop.petPolicy,
      smokingPolicy: prop.smokingPolicy,
      idRequirementPolicy: prop.idRequirementPolicy,
      depositPolicy: prop.depositPolicy,
      propertyAddressSnapshot: `${prop.addressLine1}, ${prop.areaLocality}, ${prop.city}, ${prop.state} ${prop.postalCode}`,
      gstRateInfoJson: {
        effectiveRatePercent: quote.effectiveGstPercent,
        taxRuleNote: "Calculated dynamically per configured accommodation tariff slabs.",
      },
      partnerLegalNameSnapshot: partner.legalBusinessName,
      partnerGstinSnapshot: partner.gstin,
    });

    if (isPayAtProperty) {
      // Lock inventory rows in sorted order and move hold -> booked immediately
      await tx.execute(sql`
        SELECT id FROM room_inventory
        WHERE room_type_id = ${hold.roomTypeId} AND stay_date = ANY(${dateArraySql})
        ORDER BY stay_date ASC
        FOR UPDATE
      `);
      await tx.execute(sql`
        UPDATE room_inventory
        SET held_rooms = GREATEST(0, held_rooms - ${hold.roomsCount}),
            booked_rooms = booked_rooms + ${hold.roomsCount},
            updated_at = NOW()
        WHERE room_type_id = ${hold.roomTypeId} AND stay_date = ANY(${dateArraySql})
      `);
      await tx
        .update(inventoryHolds)
        .set({ status: "CONVERTED", releasedAt: new Date() })
        .where(eq(inventoryHolds.id, hold.id));

      if (couponId) {
        await tx.insert(couponRedemptions).values({
          couponId,
          reservationId: reservation.id,
          userId: input.userId ?? null,
          customerId: resolvedCustomerId,
          discountMinor,
        });
        await tx
          .update(coupons)
          .set({ timesUsed: sql`${coupons.timesUsed} + 1` })
          .where(eq(coupons.id, couponId));
      }

      const taxConfig = await getPlatformTaxConfig();
      const halfTax = Math.floor(quote.taxesMinor / 2);
      await tx.insert(invoices).values({
        invoiceNumber: `INV-${new Date().getUTCFullYear()}-${bookingReference.replace("MS-", "")}`,
        reservationId: reservation.id,
        customerName: reservation.guestFullName,
        customerEmail: reservation.guestEmail,
        partnerLegalName: partner.legalBusinessName,
        partnerGstin: partner.gstin,
        taxableAmountMinor: Math.max(0, quote.roomSubtotalMinor - discountMinor),
        cgstMinor: halfTax,
        sgstMinor: quote.taxesMinor - halfTax,
        igstMinor: 0,
        totalMinor: totalPayableMinor,
        currencyCode: prop.currencyCode,
      });
      void taxConfig;
    }

    await recordAuditLog(
      {
        actorUserId: input.userId ?? null,
        actorRole: input.userId ? "CUSTOMER" : "GUEST",
        entityType: "RESERVATION",
        entityId: reservation.id,
        action: isPayAtProperty ? "RESERVATION_CONFIRMED_PAY_AT_PROPERTY" : "RESERVATION_INITIATED",
        newState: {
          bookingReference,
          totalPayableMinor,
          paymentMethod: input.paymentMethod,
        },
        ipAddress: input.ipAddress,
      },
      tx
    );

    return reservation;
  });

  if (isPayAtProperty) {
    if (created.userId) {
      await dispatchNotification({
        userId: created.userId,
        channel: "EMAIL",
        eventType: "BOOKING_CONFIRMED",
        subject: `Booking Confirmed (${created.bookingReference}) — ${prop.name}`,
        bodyText: `Your Pay-at-Property reservation at ${prop.name} (${hold.checkIn} to ${hold.checkOut}) is confirmed. Reference: ${created.bookingReference}.`,
        isTransactional: true,
      });
    }
    await notifyPartnerUsersForProperty(
      prop.partnerId,
      "NEW_BOOKING",
      `New Reservation ${created.bookingReference} — ${prop.name}`,
      `Guest ${created.guestFullName} booked ${hold.roomsCount} room(s) (${room.name}) from ${hold.checkIn} to ${hold.checkOut}.`
    );
    return { reservation: created, payment: null, checkoutOptions: null };
  }

  // Create online payment gateway order
  const adapter = getActivePaymentAdapter();
  const order = await adapter.createOrder({
    reservationId: created.id,
    bookingReference: created.bookingReference,
    amountMinor: created.totalPayableMinor,
    currencyCode: created.currencyCode,
    method: input.paymentMethod,
    customerEmail: created.guestEmail,
    customerPhone: created.guestPhone,
  });

  const [paymentRow] = await db
    .insert(payments)
    .values({
      reservationId: created.id,
      idempotencyKey: `pay_${input.idempotencyKey}`,
      provider: order.provider,
      providerOrderId: order.providerOrderId,
      method: input.paymentMethod,
      amountMinor: created.totalPayableMinor,
      currencyCode: created.currencyCode,
      status: "INITIATED",
      metadataJson: { bookingReference: created.bookingReference },
    })
    .returning();

  return {
    reservation: created,
    payment: paymentRow,
    checkoutOptions: order.checkoutOptions,
  };
}

export async function confirmPaymentTx(
  tx: DbTransaction,
  params: {
    paymentId: string;
    providerPaymentId: string;
    signatureVerified: boolean;
    actorUserId?: string | null;
    source: "CLIENT_CALLBACK" | "WEBHOOK";
  }
) {
  const lockedPay = await tx.execute<{
    id: string;
    reservation_id: string;
    status: string;
    amount_minor: number;
  }>(sql`
    SELECT id, reservation_id, status, amount_minor
    FROM payments
    WHERE id = ${params.paymentId}
    FOR UPDATE
  `);
  const pay = lockedPay.rows[0];
  if (!pay) {
    throw new AppError("Payment record not found.", 404, "PAYMENT_NOT_FOUND");
  }

  const lockedRes = await tx.execute<{
    id: string;
    booking_reference: string;
    status: string;
    hold_id: string | null;
    property_id: string;
    partner_id: string;
    user_id: string | null;
    customer_id: string | null;
    check_in: string;
    check_out: string;
    rooms_count: number;
    room_subtotal_minor: number;
    taxes_minor: number;
    discount_minor: number;
    total_payable_minor: number;
    currency_code: string;
    coupon_id: string | null;
    guest_full_name: string;
    guest_email: string;
  }>(sql`
    SELECT id, booking_reference, status, hold_id, property_id, partner_id, user_id, customer_id,
           check_in::text, check_out::text, rooms_count, room_subtotal_minor, taxes_minor,
           discount_minor, total_payable_minor, currency_code, coupon_id, guest_full_name, guest_email
    FROM reservations
    WHERE id = ${pay.reservation_id}
    FOR UPDATE
  `);
  const res = lockedRes.rows[0];
  if (!res) {
    throw new AppError("Reservation record not found.", 404, "RESERVATION_NOT_FOUND");
  }

  // Strictly idempotent if already confirmed
  if (pay.status === "SUCCESSFUL" && res.status === "CONFIRMED") {
    return { alreadyConfirmed: true, reservationId: res.id, bookingReference: res.booking_reference };
  }

  const [resRoom] = await tx
    .select()
    .from(reservationRooms)
    .where(eq(reservationRooms.reservationId, res.id))
    .limit(1);

  if (!resRoom) {
    throw new AppError("Reservation room line item missing.", 500, "RESERVATION_CORRUPT");
  }

  const nights = enumerateStayNights(res.check_in, res.check_out);
  const dateArraySql = sql.raw(`ARRAY[${nights.map((d) => `'${d}'::date`).join(",")}]`);

  let convertedFromActiveHold = false;
  if (res.hold_id) {
    const lockedHolds = await tx.execute<{ id: string; status: string; expires_at: Date }>(sql`
      SELECT id, status, expires_at FROM inventory_holds WHERE id = ${res.hold_id} FOR UPDATE
    `);
    const hold = lockedHolds.rows[0];
    if (hold && hold.status === "ACTIVE" && new Date(hold.expires_at) > new Date()) {
      convertedFromActiveHold = true;
    }
  }

  // Lock nightly inventory rows deterministically
  const invRows = await tx.execute<{
    id: string;
    stay_date: string;
    total_rooms: number;
    booked_rooms: number;
    held_rooms: number;
  }>(sql`
    SELECT id, stay_date::text, total_rooms, booked_rooms, held_rooms
    FROM room_inventory
    WHERE room_type_id = ${resRoom.roomTypeId} AND stay_date = ANY(${dateArraySql})
    ORDER BY stay_date ASC
    FOR UPDATE
  `);

  for (const row of invRows.rows) {
    if (convertedFromActiveHold) {
      if (row.held_rooms < res.rooms_count || row.booked_rooms + row.held_rooms > row.total_rooms) {
        throw new AppError("Inventory invariant conflict during confirmation.", 409, "INVENTORY_CONFLICT");
      }
    } else {
      const free = row.total_rooms - row.booked_rooms - row.held_rooms;
      if (free < res.rooms_count) {
        // Hold expired and another guest booked the room; mark payment for refund & prevent overbooking
        await tx
          .update(payments)
          .set({
            providerPaymentId: params.providerPaymentId,
            signatureVerified: params.signatureVerified,
            status: "REFUND_PENDING",
            failureReason: "Room sold out after hold expiration; automatic refund queued.",
            updatedAt: new Date(),
          })
          .where(eq(payments.id, pay.id));
        await tx
          .update(reservations)
          .set({ status: "FAILED", updatedAt: new Date() })
          .where(eq(reservations.id, res.id));

        throw new AppError(
          "Your hold expired and the last room was booked by another guest. No reservation was created and your payment is queued for full refund.",
          409,
          "OVERBOOKING_PREVENTED"
        );
      }
    }
  }

  if (convertedFromActiveHold && res.hold_id) {
    await tx.execute(sql`
      UPDATE room_inventory
      SET held_rooms = GREATEST(0, held_rooms - ${res.rooms_count}),
          booked_rooms = booked_rooms + ${res.rooms_count},
          updated_at = NOW()
      WHERE room_type_id = ${resRoom.roomTypeId} AND stay_date = ANY(${dateArraySql})
    `);
    await tx
      .update(inventoryHolds)
      .set({ status: "CONVERTED", releasedAt: new Date() })
      .where(eq(inventoryHolds.id, res.hold_id));
  } else {
    await tx.execute(sql`
      UPDATE room_inventory
      SET booked_rooms = booked_rooms + ${res.rooms_count},
          updated_at = NOW()
      WHERE room_type_id = ${resRoom.roomTypeId} AND stay_date = ANY(${dateArraySql})
    `);
  }

  await tx
    .update(payments)
    .set({
      providerPaymentId: params.providerPaymentId,
      signatureVerified: params.signatureVerified,
      status: "SUCCESSFUL",
      paidAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(payments.id, pay.id));

  await tx
    .update(reservations)
    .set({ status: "CONFIRMED", updatedAt: new Date() })
    .where(eq(reservations.id, res.id));

  if (res.coupon_id) {
    await tx
      .insert(couponRedemptions)
      .values({
        couponId: res.coupon_id,
        reservationId: res.id,
        userId: res.user_id,
        customerId: res.customer_id,
        discountMinor: Number(res.discount_minor),
      })
      .onConflictDoNothing();
    await tx
      .update(coupons)
      .set({ timesUsed: sql`${coupons.timesUsed} + 1` })
      .where(eq(coupons.id, res.coupon_id));
  }

  const [partner] = await tx
    .select()
    .from(partners)
    .where(eq(partners.id, res.partner_id))
    .limit(1);

  const halfTax = Math.floor(Number(res.taxes_minor) / 2);
  await tx
    .insert(invoices)
    .values({
      invoiceNumber: `INV-${new Date().getUTCFullYear()}-${res.booking_reference.replace("MS-", "")}`,
      reservationId: res.id,
      customerName: res.guest_full_name,
      customerEmail: res.guest_email,
      partnerLegalName: partner?.legalBusinessName ?? "Meridian Partner",
      partnerGstin: partner?.gstin ?? null,
      taxableAmountMinor: Math.max(0, Number(res.room_subtotal_minor) - Number(res.discount_minor)),
      cgstMinor: halfTax,
      sgstMinor: Number(res.taxes_minor) - halfTax,
      igstMinor: 0,
      totalMinor: Number(res.total_payable_minor),
      currencyCode: res.currency_code,
    })
    .onConflictDoNothing();

  await recordAuditLog(
    {
      actorUserId: params.actorUserId ?? res.user_id,
      actorRole: params.source === "WEBHOOK" ? "PAYMENT_WEBHOOK" : "CUSTOMER",
      entityType: "RESERVATION",
      entityId: res.id,
      action: "PAYMENT_VERIFIED_AND_CONFIRMED",
      newState: {
        providerPaymentId: params.providerPaymentId,
        source: params.source,
      },
    },
    tx
  );

  return {
    alreadyConfirmed: false,
    reservationId: res.id,
    bookingReference: res.booking_reference,
    userId: res.user_id,
    propertyId: res.property_id,
    partnerId: res.partner_id,
    guestFullName: res.guest_full_name,
    checkIn: res.check_in,
    checkOut: res.check_out,
    roomsCount: res.rooms_count,
  };
}

export async function verifyClientPaymentAndConfirm(input: {
  reservationId: string;
  providerOrderId: string;
  providerPaymentId: string;
  signature: string;
  actorUserId?: string | null;
}) {
  const [payment] = await db
    .select()
    .from(payments)
    .where(
      and(
        eq(payments.reservationId, input.reservationId),
        eq(payments.providerOrderId, input.providerOrderId)
      )
    )
    .limit(1);

  if (!payment) {
    throw new AppError("Matching payment order not found.", 404, "PAYMENT_ORDER_NOT_FOUND");
  }

  const adapter = getActivePaymentAdapter();
  const validSig = adapter.verifyClientCallback({
    provider: payment.provider as PaymentProviderName,
    providerOrderId: input.providerOrderId,
    providerPaymentId: input.providerPaymentId,
    signature: input.signature,
  });

  if (!validSig) {
    throw new AppError(
      "Payment signature verification failed.",
      400,
      "INVALID_PAYMENT_SIGNATURE"
    );
  }

  const result = await db.transaction((tx) =>
    confirmPaymentTx(tx, {
      paymentId: payment.id,
      providerPaymentId: input.providerPaymentId,
      signatureVerified: true,
      actorUserId: input.actorUserId,
      source: "CLIENT_CALLBACK",
    })
  );

  if (!result.alreadyConfirmed && result.propertyId) {
    const [prop] = await db
      .select({ name: properties.name })
      .from(properties)
      .where(eq(properties.id, result.propertyId))
      .limit(1);

    if (result.userId) {
      await dispatchNotification({
        userId: result.userId,
        channel: "EMAIL",
        eventType: "BOOKING_AND_PAYMENT_CONFIRMED",
        subject: `Booking Confirmed (${result.bookingReference}) — ${prop?.name ?? "Hotel"}`,
        bodyText: `Payment verified and reservation confirmed for ${result.checkIn} to ${result.checkOut}. Reference: ${result.bookingReference}.`,
        isTransactional: true,
      });
    }
    if (result.partnerId) {
      await notifyPartnerUsersForProperty(
        result.partnerId,
        "NEW_CONFIRMED_BOOKING",
        `New Confirmed Booking ${result.bookingReference} — ${prop?.name ?? "Property"}`,
        `Guest ${result.guestFullName} confirmed ${result.roomsCount} room(s) for ${result.checkIn} to ${result.checkOut}.`
      );
    }
  }

  return result;
}

export async function markPaymentFailed(input: {
  reservationId: string;
  providerOrderId: string;
  reason: string;
  actorUserId?: string | null;
}) {
  await db.transaction(async (tx) => {
    const [payment] = await tx
      .select()
      .from(payments)
      .where(
        and(
          eq(payments.reservationId, input.reservationId),
          eq(payments.providerOrderId, input.providerOrderId)
        )
      )
      .limit(1);
    if (!payment || payment.status === "SUCCESSFUL") return;

    await tx
      .update(payments)
      .set({ status: "FAILED", failureReason: input.reason, updatedAt: new Date() })
      .where(eq(payments.id, payment.id));

    const [res] = await tx
      .select()
      .from(reservations)
      .where(eq(reservations.id, input.reservationId))
      .limit(1);

    if (res && res.status === "PENDING_PAYMENT") {
      await tx
        .update(reservations)
        .set({ status: "FAILED", updatedAt: new Date() })
        .where(eq(reservations.id, res.id));

      if (res.holdId) {
        const nights = enumerateStayNights(res.checkIn, res.checkOut);
        const [resRoom] = await tx
          .select()
          .from(reservationRooms)
          .where(eq(reservationRooms.reservationId, res.id))
          .limit(1);
        if (resRoom && nights.length > 0) {
          const dateArraySql = sql.raw(`ARRAY[${nights.map((d) => `'${d}'::date`).join(",")}]`);
          await tx.execute(sql`
            UPDATE room_inventory
            SET held_rooms = GREATEST(0, held_rooms - ${res.roomsCount}), updated_at = NOW()
            WHERE room_type_id = ${resRoom.roomTypeId} AND stay_date = ANY(${dateArraySql})
          `);
        }
        await tx
          .update(inventoryHolds)
          .set({ status: "RELEASED", releasedAt: new Date() })
          .where(and(eq(inventoryHolds.id, res.holdId), eq(inventoryHolds.status, "ACTIVE")));
      }
    }

    if (res?.userId) {
      await dispatchNotification({
        userId: res.userId,
        channel: "EMAIL",
        eventType: "PAYMENT_FAILED",
        subject: `Payment unsuccessful for reservation ${res.bookingReference}`,
        bodyText: `Your payment attempt did not complete (${input.reason}). You can retry from My Bookings or initiate a fresh reservation.`,
        isTransactional: true,
      });
    }
  });
}

export async function processPaymentWebhook(input: {
  rawBody: string;
  signatureHeader: string;
  providerEventId: string;
  eventType: string;
  providerOrderId: string;
  providerPaymentId?: string;
  failureReason?: string;
}) {
  const adapter = getActivePaymentAdapter();
  const signatureValid = adapter.verifyWebhookSignature(
    input.rawBody,
    input.signatureHeader
  );

  // Check duplicate webhook delivery idempotently
  const [existingEvent] = await db
    .select()
    .from(paymentWebhookEvents)
    .where(eq(paymentWebhookEvents.providerEventId, input.providerEventId))
    .limit(1);

  if (existingEvent) {
    return { duplicate: true, processed: Boolean(existingEvent.processedAt) };
  }

  let payloadJson: Record<string, unknown> = {};
  try {
    payloadJson = JSON.parse(input.rawBody) as Record<string, unknown>;
  } catch {
    payloadJson = { raw: input.rawBody };
  }

  const [payment] = await db
    .select()
    .from(payments)
    .where(eq(payments.providerOrderId, input.providerOrderId))
    .limit(1);

  const [eventRow] = await db
    .insert(paymentWebhookEvents)
    .values({
      provider: adapter.providerName,
      providerEventId: input.providerEventId,
      eventType: input.eventType,
      paymentId: payment?.id ?? null,
      payloadJson,
      signatureValid,
    })
    .returning();

  if (!signatureValid) {
    throw new AppError("Invalid webhook signature.", 401, "INVALID_WEBHOOK_SIGNATURE");
  }

  if (!payment) {
    return { duplicate: false, processed: false, reason: "Order not found" };
  }

  if (input.eventType === "payment.captured" && input.providerPaymentId) {
    await db.transaction((tx) =>
      confirmPaymentTx(tx, {
        paymentId: payment.id,
        providerPaymentId: input.providerPaymentId!,
        signatureVerified: true,
        source: "WEBHOOK",
      })
    );
  } else if (input.eventType === "payment.failed") {
    await markPaymentFailed({
      reservationId: payment.reservationId,
      providerOrderId: payment.providerOrderId,
      reason: input.failureReason || "Gateway reported payment failure",
    });
  }

  await db
    .update(paymentWebhookEvents)
    .set({ processedAt: new Date() })
    .where(eq(paymentWebhookEvents.id, eventRow.id));

  return { duplicate: false, processed: true };
}

export async function getCancellationPreview(reservationId: string) {
  const [res] = await db
    .select()
    .from(reservations)
    .where(eq(reservations.id, reservationId))
    .limit(1);

  if (!res) {
    throw new AppError("Reservation not found.", 404, "RESERVATION_NOT_FOUND");
  }

  const [policy] = await db
    .select()
    .from(bookingPolicySnapshots)
    .where(eq(bookingPolicySnapshots.reservationId, res.id))
    .limit(1);

  const [paid] = await db
    .select()
    .from(payments)
    .where(and(eq(payments.reservationId, res.id), eq(payments.status, "SUCCESSFUL")))
    .limit(1);

  const paidAmountMinor = paid ? paid.amountMinor : 0;
  const now = new Date();

  let cancellationChargeMinor = 0;
  let refundEligibleMinor = 0;
  let policyNote = policy?.cancellationPolicyText ?? "Standard property cancellation terms apply.";

  if (paidAmountMinor > 0) {
    const code = policy?.cancellationPolicyCode ?? "FREE_48H";
    if (code === "NON_REFUNDABLE") {
      cancellationChargeMinor = paidAmountMinor;
      refundEligibleMinor = 0;
    } else if (policy?.freeCancelDeadlineAt && now <= policy.freeCancelDeadlineAt) {
      cancellationChargeMinor = 0;
      refundEligibleMinor = paidAmountMinor;
    } else if (code === "FREE_48H") {
      // 1-night stay penalty
      const firstNightShare = Math.min(
        paidAmountMinor,
        Math.round(paidAmountMinor / Math.max(1, res.nightsCount))
      );
      cancellationChargeMinor = firstNightShare;
      refundEligibleMinor = Math.max(0, paidAmountMinor - firstNightShare);
    } else {
      // 50% charge
      cancellationChargeMinor = Math.round(paidAmountMinor * 0.5);
      refundEligibleMinor = Math.max(0, paidAmountMinor - cancellationChargeMinor);
    }
  }

  return {
    reservationId: res.id,
    bookingReference: res.bookingReference,
    status: res.status,
    canCancel: ["CONFIRMED", "MODIFIED", "PENDING_PAYMENT"].includes(res.status),
    paidAmountMinor,
    cancellationChargeMinor,
    refundEligibleMinor,
    policyCode: policy?.cancellationPolicyCode ?? "FREE_48H",
    policyNote,
    freeCancelDeadlineAt: policy?.freeCancelDeadlineAt ?? null,
  };
}

export async function cancelReservationAndInitiateRefund(input: {
  reservationId: string;
  actorUserId: string;
  actorRole: string;
  reason: string;
}) {
  const preview = await getCancellationPreview(input.reservationId);
  if (!preview.canCancel) {
    throw new AppError(
      `Reservation in status ${preview.status} cannot be cancelled.`,
      400,
      "CANCELLATION_NOT_ALLOWED"
    );
  }

  const outcome = await db.transaction(async (tx) => {
    const [res] = await tx
      .select()
      .from(reservations)
      .where(eq(reservations.id, input.reservationId))
      .limit(1);
    if (!res) throw new AppError("Reservation not found.", 404, "RESERVATION_NOT_FOUND");

    const [resRoom] = await tx
      .select()
      .from(reservationRooms)
      .where(eq(reservationRooms.reservationId, res.id))
      .limit(1);

    const nights = enumerateStayNights(res.checkIn, res.checkOut);
    if (resRoom && nights.length > 0) {
      const dateArraySql = sql.raw(`ARRAY[${nights.map((d) => `'${d}'::date`).join(",")}]`);
      await tx.execute(sql`
        SELECT id FROM room_inventory
        WHERE room_type_id = ${resRoom.roomTypeId} AND stay_date = ANY(${dateArraySql})
        ORDER BY stay_date ASC
        FOR UPDATE
      `);

      if (res.status === "PENDING_PAYMENT") {
        await tx.execute(sql`
          UPDATE room_inventory
          SET held_rooms = GREATEST(0, held_rooms - ${res.roomsCount}), updated_at = NOW()
          WHERE room_type_id = ${resRoom.roomTypeId} AND stay_date = ANY(${dateArraySql})
        `);
        if (res.holdId) {
          await tx
            .update(inventoryHolds)
            .set({ status: "RELEASED", releasedAt: new Date() })
            .where(eq(inventoryHolds.id, res.holdId));
        }
      } else {
        await tx.execute(sql`
          UPDATE room_inventory
          SET booked_rooms = GREATEST(0, booked_rooms - ${res.roomsCount}), updated_at = NOW()
          WHERE room_type_id = ${resRoom.roomTypeId} AND stay_date = ANY(${dateArraySql})
        `);
      }
    }

    await tx
      .update(reservations)
      .set({
        status: "CANCELLED",
        cancelledAt: new Date(),
        cancellationReason: input.reason,
        refundEligibleMinor: preview.refundEligibleMinor,
        updatedAt: new Date(),
      })
      .where(eq(reservations.id, res.id));

    let refundRow = null;
    if (preview.refundEligibleMinor > 0) {
      const [paid] = await tx
        .select()
        .from(payments)
        .where(and(eq(payments.reservationId, res.id), eq(payments.status, "SUCCESSFUL")))
        .limit(1);

      if (paid) {
        const adapter = getActivePaymentAdapter();
        const gwRefund = await adapter.initiateRefund({
          providerPaymentId: paid.providerPaymentId || paid.providerOrderId,
          amountMinor: preview.refundEligibleMinor,
          reason: input.reason,
        });

        const [insertedRefund] = await tx
          .insert(refunds)
          .values({
            paymentId: paid.id,
            reservationId: res.id,
            idempotencyKey: `rfnd_${res.id}_${crypto.randomBytes(4).toString("hex")}`,
            amountMinor: preview.refundEligibleMinor,
            currencyCode: res.currencyCode,
            reason: input.reason,
            status: gwRefund.status,
            providerRefundId: gwRefund.providerRefundId,
            initiatedByUserId: input.actorUserId,
          })
          .returning();

        refundRow = insertedRefund;

        await tx
          .update(payments)
          .set({
            status:
              preview.refundEligibleMinor < paid.amountMinor
                ? "PARTIALLY_REFUNDED"
                : "REFUND_PENDING",
            updatedAt: new Date(),
          })
          .where(eq(payments.id, paid.id));
      }
    }

    await recordAuditLog(
      {
        actorUserId: input.actorUserId,
        actorRole: input.actorRole,
        entityType: "RESERVATION",
        entityId: res.id,
        action: "RESERVATION_CANCELLED",
        previousState: { status: res.status },
        newState: {
          status: "CANCELLED",
          reason: input.reason,
          refundEligibleMinor: preview.refundEligibleMinor,
        },
      },
      tx
    );

    return { reservation: res, refund: refundRow };
  });

  if (outcome.reservation.userId) {
    await dispatchNotification({
      userId: outcome.reservation.userId,
      channel: "EMAIL",
      eventType: "BOOKING_CANCELLED",
      subject: `Cancellation Confirmed (${outcome.reservation.bookingReference})`,
      bodyText:
        preview.refundEligibleMinor > 0
          ? `Reservation ${outcome.reservation.bookingReference} has been cancelled. A refund of ₹${(preview.refundEligibleMinor / 100).toFixed(2)} has been initiated (bank processing times typically take 5-7 business days).`
          : `Reservation ${outcome.reservation.bookingReference} has been cancelled per the applicable rate policy.`,
      isTransactional: true,
    });
  }

  await notifyPartnerUsersForProperty(
    outcome.reservation.partnerId,
    "BOOKING_CANCELLED",
    `Booking Cancelled: ${outcome.reservation.bookingReference}`,
    `Reservation ${outcome.reservation.bookingReference} was cancelled. Reason: ${input.reason}. Released inventory for ${outcome.reservation.checkIn} to ${outcome.reservation.checkOut}.`
  );

  return {
    bookingReference: outcome.reservation.bookingReference,
    status: "CANCELLED",
    refundEligibleMinor: preview.refundEligibleMinor,
    refund: outcome.refund,
  };
}

export async function modifyReservationDatesOrRooms(input: {
  reservationId: string;
  actorUserId: string;
  newCheckIn?: string;
  newCheckOut?: string;
  newRoomTypeId?: string;
  newRatePlanId?: string;
  newRoomsCount?: number;
  newAdultsCount?: number;
  newChildrenCount?: number;
  reason: string;
}) {
  return db.transaction(async (tx) => {
    await releaseExpiredHoldsTx(tx);

    const [res] = await tx
      .select()
      .from(reservations)
      .where(eq(reservations.id, input.reservationId))
      .limit(1);
    if (!res) throw new AppError("Reservation not found.", 404, "RESERVATION_NOT_FOUND");
    if (!["CONFIRMED", "MODIFIED"].includes(res.status)) {
      throw new AppError(
        "Only confirmed reservations can be modified.",
        400,
        "MODIFICATION_NOT_ALLOWED"
      );
    }

    const [currentRoomLine] = await tx
      .select()
      .from(reservationRooms)
      .where(eq(reservationRooms.reservationId, res.id))
      .limit(1);
    if (!currentRoomLine) {
      throw new AppError("Reservation room line missing.", 500, "RESERVATION_CORRUPT");
    }

    const targetCheckIn = input.newCheckIn ?? res.checkIn;
    const targetCheckOut = input.newCheckOut ?? res.checkOut;
    const targetRoomTypeId = input.newRoomTypeId ?? currentRoomLine.roomTypeId;
    const targetRatePlanId = input.newRatePlanId ?? currentRoomLine.ratePlanId;
    const targetRoomsCount = input.newRoomsCount ?? res.roomsCount;
    const targetAdultsCount = input.newAdultsCount ?? res.adultsCount;
    const targetChildrenCount = input.newChildrenCount ?? res.childrenCount;

    const targetNights = enumerateStayNights(targetCheckIn, targetCheckOut);
    const targetNightsCount = nightsBetween(targetCheckIn, targetCheckOut);

    const [targetRoom] = await tx
      .select()
      .from(roomTypes)
      .where(and(eq(roomTypes.id, targetRoomTypeId), eq(roomTypes.propertyId, res.propertyId)))
      .limit(1);
    if (!targetRoom || !targetRoom.isActive) {
      throw new AppError("Target room category is unavailable.", 404, "ROOM_NOT_FOUND");
    }

    const occ = validateRoomOccupancy({
      roomsCount: targetRoomsCount,
      adultsCount: targetAdultsCount,
      childrenCount: targetChildrenCount,
      childAges: res.childAgesJson,
      maxAdultsPerRoom: targetRoom.maxAdults,
      maxChildrenPerRoom: targetRoom.maxChildren,
      maxOccupancyPerRoom: targetRoom.maxOccupancy,
    });
    if (!occ.ok) {
      throw new AppError(occ.reason || "Occupancy invalid.", 400, "OCCUPANCY_EXCEEDED");
    }

    const [targetPlan] = await tx
      .select()
      .from(ratePlans)
      .where(
        and(
          eq(ratePlans.id, targetRatePlanId),
          eq(ratePlans.roomTypeId, targetRoomTypeId),
          eq(ratePlans.isActive, true)
        )
      )
      .limit(1);
    if (!targetPlan) {
      throw new AppError("Target rate plan unavailable.", 404, "RATE_PLAN_NOT_FOUND");
    }

    // Release old inventory inside transaction first (in deterministic lock order)
    const oldNights = enumerateStayNights(res.checkIn, res.checkOut);
    const oldDatesSql = sql.raw(`ARRAY[${oldNights.map((d) => `'${d}'::date`).join(",")}]`);
    await tx.execute(sql`
      SELECT id FROM room_inventory
      WHERE room_type_id = ${currentRoomLine.roomTypeId} AND stay_date = ANY(${oldDatesSql})
      ORDER BY stay_date ASC
      FOR UPDATE
    `);
    await tx.execute(sql`
      UPDATE room_inventory
      SET booked_rooms = GREATEST(0, booked_rooms - ${res.roomsCount}), updated_at = NOW()
      WHERE room_type_id = ${currentRoomLine.roomTypeId} AND stay_date = ANY(${oldDatesSql})
    `);

    // Lock and validate target inventory
    const newDatesSql = sql.raw(`ARRAY[${targetNights.map((d) => `'${d}'::date`).join(",")}]`);
    const targetInv = await tx.execute<{
      stay_date: string;
      total_rooms: number;
      booked_rooms: number;
      held_rooms: number;
      is_closed: boolean;
      min_stay: number;
      max_stay: number;
    }>(sql`
      SELECT stay_date::text, total_rooms, booked_rooms, held_rooms, is_closed, min_stay, max_stay
      FROM room_inventory
      WHERE room_type_id = ${targetRoomTypeId} AND stay_date = ANY(${newDatesSql})
      ORDER BY stay_date ASC
      FOR UPDATE
    `);

    if (targetInv.rows.length !== targetNights.length) {
      throw new AppError("Inventory unavailable for modified dates.", 409, "INVENTORY_MISSING");
    }

    for (const row of targetInv.rows) {
      if (row.is_closed) {
        throw new AppError(`Date ${row.stay_date} is closed.`, 409, "DATE_CLOSED");
      }
      if (targetNightsCount < row.min_stay || targetNightsCount > row.max_stay) {
        throw new AppError(
          `Stay length must be between ${row.min_stay} and ${row.max_stay} nights.`,
          400,
          "STAY_RESTRICTION"
        );
      }
      const free = row.total_rooms - row.booked_rooms - row.held_rooms;
      if (free < targetRoomsCount) {
        throw new AppError(
          `Only ${Math.max(0, free)} room(s) available on ${row.stay_date}.`,
          409,
          "INSUFFICIENT_INVENTORY"
        );
      }
    }

    await tx.execute(sql`
      UPDATE room_inventory
      SET booked_rooms = booked_rooms + ${targetRoomsCount}, updated_at = NOW()
      WHERE room_type_id = ${targetRoomTypeId} AND stay_date = ANY(${newDatesSql})
    `);

    const newQuote = await calculateStayQuote({
      roomTypeId: targetRoomTypeId,
      ratePlanId: targetRatePlanId,
      checkIn: targetCheckIn,
      checkOut: targetCheckOut,
      roomsCount: targetRoomsCount,
    });

    const newTotalMinor = Math.max(
      0,
      newQuote.roomSubtotalMinor +
        newQuote.taxesMinor +
        newQuote.mandatoryChargesMinor -
        res.discountMinor
    );
    const priceDeltaMinor = newTotalMinor - res.totalPayableMinor;

    // Record immutable modification history without overwriting original trail
    const [modRecord] = await tx
      .insert(reservationModifications)
      .values({
        reservationId: res.id,
        requestedByUserId: input.actorUserId,
        previousCheckIn: res.checkIn,
        previousCheckOut: res.checkOut,
        previousRoomsCount: res.roomsCount,
        previousTotalMinor: res.totalPayableMinor,
        newCheckIn: targetCheckIn,
        newCheckOut: targetCheckOut,
        newRoomsCount: targetRoomsCount,
        newRoomTypeId: targetRoomTypeId,
        newRatePlanId: targetRatePlanId,
        newTotalMinor,
        modificationFeeMinor: 0,
        priceDeltaMinor,
        reason: input.reason,
        status: "APPLIED",
      })
      .returning();

    const [updatedRes] = await tx
      .update(reservations)
      .set({
        status: "MODIFIED",
        checkIn: targetCheckIn,
        checkOut: targetCheckOut,
        nightsCount: targetNightsCount,
        roomsCount: targetRoomsCount,
        adultsCount: targetAdultsCount,
        childrenCount: targetChildrenCount,
        roomSubtotalMinor: newQuote.roomSubtotalMinor,
        taxesMinor: newQuote.taxesMinor,
        mandatoryChargesMinor: newQuote.mandatoryChargesMinor,
        totalPayableMinor: newTotalMinor,
        updatedAt: new Date(),
      })
      .where(eq(reservations.id, res.id))
      .returning();

    await tx
      .update(reservationRooms)
      .set({
        roomTypeId: targetRoomTypeId,
        ratePlanId: targetRatePlanId,
        roomTypeName: targetRoom.name,
        ratePlanName: targetPlan.name,
        roomsCount: targetRoomsCount,
        nightlyBreakdownJson: newQuote.nightlyBreakdown,
        subtotalMinor: newQuote.roomSubtotalMinor,
      })
      .where(eq(reservationRooms.id, currentRoomLine.id));

    await recordAuditLog(
      {
        actorUserId: input.actorUserId,
        actorRole: "CUSTOMER",
        entityType: "RESERVATION",
        entityId: res.id,
        action: "RESERVATION_MODIFIED",
        previousState: {
          checkIn: res.checkIn,
          checkOut: res.checkOut,
          roomsCount: res.roomsCount,
          totalPayableMinor: res.totalPayableMinor,
        },
        newState: {
          checkIn: targetCheckIn,
          checkOut: targetCheckOut,
          roomsCount: targetRoomsCount,
          totalPayableMinor: newTotalMinor,
          priceDeltaMinor,
        },
      },
      tx
    );

    return { reservation: updatedRes, modification: modRecord };
  });
}
