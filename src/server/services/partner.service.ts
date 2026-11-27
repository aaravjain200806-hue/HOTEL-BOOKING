import { and, asc, desc, eq, gte, inArray, isNull, lte, or, ilike, sql } from "drizzle-orm";
import {
  db,
  auditLogs,
  partnerSettlements,
  partners,
  partnerUsers,
  properties,
  propertyAmenities,
  propertyDocuments,
  propertyImages,
  rateCalendar,
  ratePlans,
  reservations,
  roles,
  roomAmenities,
  roomImages,
  roomInventory,
  roomTypes,
  settlementItems,
  userRoles,
} from "@/server/db";
import { addDaysIso, enumerateStayNights, todayIsoUtc } from "@/lib/utils/dates";
import { slugify } from "@/lib/utils/geo";
import { AppError } from "@/server/security/errors";
import { recordAuditLog } from "@/server/security/audit";
import { dispatchNotification } from "@/server/integrations/notifications";

export async function onboardPartnerOrganization(
  userId: string,
  input: {
    legalBusinessName: string;
    brandName: string;
    contactPersonName: string;
    contactEmail: string;
    contactPhone: string;
    gstin?: string;
    businessRegistrationNumber?: string;
    panNumber?: string;
    bankAccountHolder: string;
    bankAccountLast4: string;
    bankIfsc: string;
    bankName: string;
  }
) {
  const existingLink = await db
    .select({ partnerId: partnerUsers.partnerId })
    .from(partnerUsers)
    .where(eq(partnerUsers.userId, userId))
    .limit(1);

  if (existingLink.length > 0) {
    throw new AppError(
      "You are already linked to a partner organization.",
      409,
      "PARTNER_ALREADY_EXISTS"
    );
  }

  const [partnerRole] = await db
    .select()
    .from(roles)
    .where(eq(roles.code, "PARTNER_OWNER"))
    .limit(1);

  const partner = await db.transaction(async (tx) => {
    const [created] = await tx
      .insert(partners)
      .values({
        legalBusinessName: input.legalBusinessName.trim(),
        brandName: input.brandName.trim(),
        contactPersonName: input.contactPersonName.trim(),
        contactEmail: input.contactEmail.trim().toLowerCase(),
        contactPhone: input.contactPhone.trim(),
        gstin: input.gstin?.trim() || null,
        businessRegistrationNumber: input.businessRegistrationNumber?.trim() || null,
        panNumber: input.panNumber?.trim() || null,
        bankAccountHolder: input.bankAccountHolder.trim(),
        bankAccountLast4: input.bankAccountLast4.trim(),
        bankIfsc: input.bankIfsc.trim().toUpperCase(),
        bankName: input.bankName.trim(),
        status: "SUBMITTED",
      })
      .returning();

    await tx.insert(partnerUsers).values({
      partnerId: created.id,
      userId,
      roleTitle: "OWNER",
      isActive: true,
    });

    if (partnerRole) {
      await tx
        .insert(userRoles)
        .values({ userId, roleId: partnerRole.id })
        .onConflictDoNothing();
    }

    await recordAuditLog(
      {
        actorUserId: userId,
        actorRole: "PARTNER_OWNER",
        entityType: "PARTNER",
        entityId: created.id,
        action: "PARTNER_ONBOARDING_SUBMITTED",
        newState: { brandName: created.brandName, status: created.status },
      },
      tx
    );

    return created;
  });

  await dispatchNotification({
    userId,
    channel: "EMAIL",
    eventType: "PARTNER_APPLICATION_SUBMITTED",
    subject: `Partner Application Submitted — ${partner.brandName}`,
    bodyText: `Your partner onboarding profile for ${partner.legalBusinessName} has been submitted for verification review. Properties remain private until verification checks are completed.`,
    isTransactional: true,
  });

  return partner;
}

export async function createOrUpdatePartnerProperty(
  partnerId: string,
  actorUserId: string,
  input: {
    propertyId?: string;
    name: string;
    propertyType: string;
    destinationId: string;
    starRating?: number | null;
    tagline: string;
    description: string;
    addressLine1: string;
    areaLocality: string;
    city: string;
    state: string;
    countryCode: string;
    postalCode: string;
    latitude: number;
    longitude: number;
    checkInTime: string;
    checkOutTime: string;
    contactEmail: string;
    contactPhone: string;
    payAtPropertyEnabled: boolean;
    instantConfirmation: boolean;
    cancellationPolicyCode: string;
    childPolicy: string;
    petPolicy: string;
    smokingPolicy: string;
    idRequirementPolicy: string;
    depositPolicy: string;
    amenityCodes: string[];
    submitForApproval?: boolean;
  }
) {
  const [partner] = await db
    .select()
    .from(partners)
    .where(and(eq(partners.id, partnerId), isNull(partners.deletedAt)))
    .limit(1);

  if (!partner) {
    throw new AppError("Partner organization not found.", 404, "PARTNER_NOT_FOUND");
  }

  return db.transaction(async (tx) => {
    let propertyRow;
    if (input.propertyId) {
      const [existing] = await tx
        .select()
        .from(properties)
        .where(
          and(
            eq(properties.id, input.propertyId),
            eq(properties.partnerId, partnerId),
            isNull(properties.deletedAt)
          )
        )
        .limit(1);
      if (!existing) {
        throw new AppError("Property not found in your organization.", 404, "PROPERTY_NOT_FOUND");
      }

      const nextStatus = input.submitForApproval
        ? existing.status === "APPROVED"
          ? "APPROVED"
          : "SUBMITTED"
        : existing.status;

      const [updated] = await tx
        .update(properties)
        .set({
          name: input.name,
          propertyType: input.propertyType,
          destinationId: input.destinationId,
          starRating: input.starRating ?? null,
          tagline: input.tagline,
          description: input.description,
          addressLine1: input.addressLine1,
          areaLocality: input.areaLocality,
          city: input.city,
          state: input.state,
          countryCode: input.countryCode,
          postalCode: input.postalCode,
          latitude: String(input.latitude),
          longitude: String(input.longitude),
          checkInTime: input.checkInTime,
          checkOutTime: input.checkOutTime,
          contactEmail: input.contactEmail,
          contactPhone: input.contactPhone,
          payAtPropertyEnabled: input.payAtPropertyEnabled,
          instantConfirmation: input.instantConfirmation,
          cancellationPolicyCode: input.cancellationPolicyCode,
          childPolicy: input.childPolicy,
          petPolicy: input.petPolicy,
          smokingPolicy: input.smokingPolicy,
          idRequirementPolicy: input.idRequirementPolicy,
          depositPolicy: input.depositPolicy,
          status: nextStatus,
          updatedAt: new Date(),
        })
        .where(eq(properties.id, existing.id))
        .returning();
      propertyRow = updated;

      await tx
        .delete(propertyAmenities)
        .where(eq(propertyAmenities.propertyId, existing.id));
    } else {
      const baseSlug = slugify(`${input.name}-${input.city}`);
      const slug = `${baseSlug}-${Math.random().toString(36).slice(2, 6)}`;
      const [created] = await tx
        .insert(properties)
        .values({
          partnerId,
          destinationId: input.destinationId,
          name: input.name,
          slug,
          propertyType: input.propertyType,
          status: input.submitForApproval ? "SUBMITTED" : "DRAFT",
          isVerified: false,
          starRating: input.starRating ?? null,
          starClassificationVerified: false,
          tagline: input.tagline,
          description: input.description,
          addressLine1: input.addressLine1,
          areaLocality: input.areaLocality,
          city: input.city,
          state: input.state,
          countryCode: input.countryCode,
          postalCode: input.postalCode,
          latitude: String(input.latitude),
          longitude: String(input.longitude),
          checkInTime: input.checkInTime,
          checkOutTime: input.checkOutTime,
          contactEmail: input.contactEmail,
          contactPhone: input.contactPhone,
          payAtPropertyEnabled: input.payAtPropertyEnabled,
          instantConfirmation: input.instantConfirmation,
          cancellationPolicyCode: input.cancellationPolicyCode,
          childPolicy: input.childPolicy,
          petPolicy: input.petPolicy,
          smokingPolicy: input.smokingPolicy,
          idRequirementPolicy: input.idRequirementPolicy,
          depositPolicy: input.depositPolicy,
        })
        .returning();
      propertyRow = created;
    }

    if (input.amenityCodes.length > 0) {
      await tx.insert(propertyAmenities).values(
        input.amenityCodes.map((code) => ({
          propertyId: propertyRow.id,
          amenityCode: code,
          verifiedByPartner: true,
        }))
      );
    }

    await recordAuditLog(
      {
        actorUserId,
        actorRole: "PARTNER_OWNER",
        entityType: "PROPERTY",
        entityId: propertyRow.id,
        action: input.propertyId ? "PROPERTY_UPDATED" : "PROPERTY_CREATED",
        newState: { name: propertyRow.name, status: propertyRow.status },
      },
      tx
    );

    return propertyRow;
  });
}

export async function createPartnerRoomType(
  partnerId: string,
  actorUserId: string,
  input: {
    propertyId: string;
    name: string;
    category: string;
    description: string;
    bedType: string;
    bedsCount: number;
    maxAdults: number;
    maxChildren: number;
    maxOccupancy: number;
    sizeSqMeters?: number | null;
    totalUnits: number;
    basePriceMinor: number;
    weekendPriceMinor?: number | null;
    amenityCodes: string[];
    mealPlanCode: string;
    cancellationPolicyCode: string;
    imageUrl?: string;
  }
) {
  const [prop] = await db
    .select()
    .from(properties)
    .where(and(eq(properties.id, input.propertyId), eq(properties.partnerId, partnerId)))
    .limit(1);

  if (!prop) {
    throw new AppError("Property not found for this partner.", 404, "PROPERTY_NOT_FOUND");
  }

  return db.transaction(async (tx) => {
    const slug = `${slugify(input.name)}-${Math.random().toString(36).slice(2, 6)}`;
    const [room] = await tx
      .insert(roomTypes)
      .values({
        propertyId: prop.id,
        name: input.name,
        slug,
        category: input.category,
        description: input.description,
        bedType: input.bedType,
        bedsCount: input.bedsCount,
        maxAdults: input.maxAdults,
        maxChildren: input.maxChildren,
        maxOccupancy: input.maxOccupancy,
        sizeSqMeters: input.sizeSqMeters ?? null,
        totalUnits: input.totalUnits,
        basePriceMinor: input.basePriceMinor,
        weekendPriceMinor: input.weekendPriceMinor ?? null,
        currencyCode: prop.currencyCode,
        isActive: true,
      })
      .returning();

    if (input.amenityCodes.length > 0) {
      await tx.insert(roomAmenities).values(
        input.amenityCodes.map((code) => ({
          roomTypeId: room.id,
          amenityCode: code,
        }))
      );
    }

    if (input.imageUrl) {
      await tx.insert(roomImages).values({
        roomTypeId: room.id,
        url: input.imageUrl,
        altText: `${room.name} at ${prop.name}`,
        sortOrder: 0,
      });
    }

    const [plan] = await tx
      .insert(ratePlans)
      .values({
        propertyId: prop.id,
        roomTypeId: room.id,
        name:
          input.mealPlanCode === "BREAKFAST_INCLUDED"
            ? "Bed & Breakfast Rate"
            : "Standard Flexible Rate",
        mealPlanCode: input.mealPlanCode,
        cancellationPolicyCode: input.cancellationPolicyCode,
        isPayAtProperty: prop.payAtPropertyEnabled,
        isInstantConfirmation: prop.instantConfirmation,
      })
      .returning();

    // Seed 90 days of inventory forward so room is immediately manageable in calendar
    const today = todayIsoUtc();
    const invRows = [];
    for (let i = 0; i < 90; i += 1) {
      invRows.push({
        roomTypeId: room.id,
        stayDate: addDaysIso(today, i),
        totalRooms: input.totalUnits,
        bookedRooms: 0,
        heldRooms: 0,
        isClosed: false,
        minStay: 1,
        maxStay: 30,
      });
    }
    await tx.insert(roomInventory).values(invRows);

    await recordAuditLog(
      {
        actorUserId,
        actorRole: "PARTNER_OWNER",
        entityType: "ROOM_TYPE",
        entityId: room.id,
        action: "ROOM_CREATED",
        newState: { name: room.name, totalUnits: room.totalUnits, basePriceMinor: room.basePriceMinor },
      },
      tx
    );

    return { room, ratePlan: plan };
  });
}

export async function applyRateAndInventoryUpdate(
  partnerId: string,
  actorUserId: string,
  input: {
    roomTypeId: string;
    ratePlanId: string;
    startDate: string;
    endDate: string;
    priceMinor?: number;
    availableUnitsOverride?: number;
    isClosed?: boolean;
    minStay?: number;
    maxStay?: number;
    reason?: string;
  }
) {
  const [room] = await db
    .select({ room: roomTypes, propertyPartnerId: properties.partnerId })
    .from(roomTypes)
    .innerJoin(properties, eq(roomTypes.propertyId, properties.id))
    .where(eq(roomTypes.id, input.roomTypeId))
    .limit(1);

  if (!room || room.propertyPartnerId !== partnerId) {
    throw new AppError("Room category does not belong to your partner account.", 403, "FORBIDDEN");
  }

  // Inclusive range [startDate, endDate]
  const inclusiveEndExclusive = addDaysIso(input.endDate, 1);
  const dates = enumerateStayNights(input.startDate, inclusiveEndExclusive);
  if (dates.length > 90) {
    throw new AppError("Calendar batch updates are limited to 90 days per request.", 400, "RANGE_TOO_LARGE");
  }

  return db.transaction(async (tx) => {
    for (const stayDate of dates) {
      const [existingInv] = await tx
        .select()
        .from(roomInventory)
        .where(and(eq(roomInventory.roomTypeId, input.roomTypeId), eq(roomInventory.stayDate, stayDate)))
        .limit(1);

      const minBookedHeld = existingInv
        ? existingInv.bookedRooms + existingInv.heldRooms
        : 0;

      const targetTotal =
        input.availableUnitsOverride !== undefined
          ? Math.max(minBookedHeld, input.availableUnitsOverride + minBookedHeld)
          : existingInv?.totalRooms ?? room.room.totalUnits;

      await tx
        .insert(roomInventory)
        .values({
          roomTypeId: input.roomTypeId,
          stayDate,
          totalRooms: targetTotal,
          bookedRooms: 0,
          heldRooms: 0,
          isClosed: input.isClosed ?? false,
          minStay: input.minStay ?? 1,
          maxStay: input.maxStay ?? 30,
        })
        .onConflictDoUpdate({
          target: [roomInventory.roomTypeId, roomInventory.stayDate],
          set: {
            ...(input.availableUnitsOverride !== undefined ? { totalRooms: targetTotal } : {}),
            ...(input.isClosed !== undefined ? { isClosed: input.isClosed } : {}),
            ...(input.minStay !== undefined ? { minStay: input.minStay } : {}),
            ...(input.maxStay !== undefined ? { maxStay: input.maxStay } : {}),
            updatedAt: new Date(),
          },
        });

      if (input.priceMinor !== undefined || input.isClosed !== undefined || input.minStay !== undefined) {
        await tx
          .insert(rateCalendar)
          .values({
            roomTypeId: input.roomTypeId,
            ratePlanId: input.ratePlanId,
            stayDate,
            priceMinor: input.priceMinor ?? room.room.basePriceMinor,
            isClosed: input.isClosed ?? false,
            minStay: input.minStay ?? 1,
            maxStay: input.maxStay ?? 30,
            updatedBy: actorUserId,
          })
          .onConflictDoUpdate({
            target: [rateCalendar.roomTypeId, rateCalendar.ratePlanId, rateCalendar.stayDate],
            set: {
              ...(input.priceMinor !== undefined ? { priceMinor: input.priceMinor } : {}),
              ...(input.isClosed !== undefined ? { isClosed: input.isClosed } : {}),
              ...(input.minStay !== undefined ? { minStay: input.minStay } : {}),
              ...(input.maxStay !== undefined ? { maxStay: input.maxStay } : {}),
              updatedBy: actorUserId,
              updatedAt: new Date(),
            },
          });
      }
    }

    await recordAuditLog(
      {
        actorUserId,
        actorRole: "PARTNER_OWNER",
        entityType: "RATE_INVENTORY_CALENDAR",
        entityId: input.roomTypeId,
        action: "CALENDAR_BATCH_UPDATED",
        newState: {
          startDate: input.startDate,
          endDate: input.endDate,
          daysUpdated: dates.length,
          priceMinor: input.priceMinor,
          isClosed: input.isClosed,
          reason: input.reason,
        },
      },
      tx
    );

    return { updatedDays: dates.length };
  });
}

export async function getPartnerDashboardOverview(partnerId: string, filter?: { status?: string; q?: string }) {
  const [partner] = await db
    .select()
    .from(partners)
    .where(eq(partners.id, partnerId))
    .limit(1);

  if (!partner) throw new AppError("Partner not found.", 404, "PARTNER_NOT_FOUND");

  const props = await db
    .select()
    .from(properties)
    .where(and(eq(properties.partnerId, partnerId), isNull(properties.deletedAt)))
    .orderBy(desc(properties.createdAt));

  const propIds = props.map((p) => p.id);
  const [rooms, plans, docs, imgs] =
    propIds.length > 0
      ? await Promise.all([
          db.select().from(roomTypes).where(inArray(roomTypes.propertyId, propIds)),
          db.select().from(ratePlans).where(inArray(ratePlans.propertyId, propIds)),
          db.select().from(propertyDocuments).where(eq(propertyDocuments.partnerId, partnerId)),
          db.select().from(propertyImages).where(inArray(propertyImages.propertyId, propIds)).orderBy(asc(propertyImages.sortOrder)),
        ])
      : [[], [], [], []];

  const bookingWhere = [eq(reservations.partnerId, partnerId)];
  if (filter?.status && filter.status !== "ALL") {
    bookingWhere.push(eq(reservations.status, filter.status));
  }
  if (filter?.q) {
    const pat = `%${filter.q.trim()}%`;
    bookingWhere.push(
      or(
        ilike(reservations.bookingReference, pat),
        ilike(reservations.guestFullName, pat),
        ilike(reservations.guestPhone, pat)
      )!
    );
  }

  const bookingRows = await db
    .select()
    .from(reservations)
    .where(and(...bookingWhere))
    .orderBy(desc(reservations.createdAt))
    .limit(100);

  const settlements = await db
    .select()
    .from(partnerSettlements)
    .where(eq(partnerSettlements.partnerId, partnerId))
    .orderBy(desc(partnerSettlements.createdAt));

  // Real DB financial aggregations (zero fabricated numbers)
  const confirmedOrCompleted = bookingRows.filter((b) =>
    ["CONFIRMED", "MODIFIED", "COMPLETED"].includes(b.status)
  );
  const grossBookingMinor = confirmedOrCompleted.reduce((s, r) => s + r.totalPayableMinor, 0);
  const commissionMinor = confirmedOrCompleted.reduce((s, r) => s + r.commissionMinor, 0);
  const refundsMinor = bookingRows
    .filter((b) => b.status === "CANCELLED")
    .reduce((s, r) => s + r.refundEligibleMinor, 0);
  const paidSettlementsMinor = settlements
    .filter((s) => s.status === "PAID" || s.status === "RECONCILED")
    .reduce((sum, s) => sum + s.netPayableMinor, 0);
  const netPayableTotalMinor = confirmedOrCompleted.reduce(
    (s, r) => s + r.netPartnerSettlementMinor,
    0
  );

  const recentAudit = await db
    .select()
    .from(auditLogs)
    .where(eq(auditLogs.entityType, "RATE_INVENTORY_CALENDAR"))
    .orderBy(desc(auditLogs.createdAt))
    .limit(15);

  return {
    partner,
    properties: props,
    rooms,
    ratePlans: plans,
    documents: docs,
    images: imgs,
    bookings: bookingRows,
    settlements,
    recentCalendarAudit: recentAudit,
    metrics: {
      totalBookings: bookingRows.length,
      confirmedBookings: confirmedOrCompleted.length,
      grossBookingMinor,
      commissionMinor,
      refundsMinor,
      netPayableTotalMinor,
      paidSettlementsMinor,
      pendingSettlementsMinor: Math.max(0, netPayableTotalMinor - paidSettlementsMinor),
    },
  };
}

export async function getPartnerCalendarMatrix(roomTypeId: string, partnerId: string, startDate: string, days = 14) {
  const [room] = await db
    .select({ room: roomTypes, partnerId: properties.partnerId })
    .from(roomTypes)
    .innerJoin(properties, eq(roomTypes.propertyId, properties.id))
    .where(eq(roomTypes.id, roomTypeId))
    .limit(1);

  if (!room || room.partnerId !== partnerId) {
    throw new AppError("Room not accessible.", 403, "FORBIDDEN");
  }

  const endDate = addDaysIso(startDate, days);
  const dates = enumerateStayNights(startDate, endDate);

  const [invRows, calRows, plans] = await Promise.all([
    db
      .select()
      .from(roomInventory)
      .where(and(eq(roomInventory.roomTypeId, roomTypeId), inArray(roomInventory.stayDate, dates))),
    db
      .select()
      .from(rateCalendar)
      .where(and(eq(rateCalendar.roomTypeId, roomTypeId), inArray(rateCalendar.stayDate, dates))),
    db.select().from(ratePlans).where(eq(ratePlans.roomTypeId, roomTypeId)),
  ]);

  const invMap = new Map(invRows.map((i) => [i.stayDate, i]));
  const calMap = new Map(calRows.map((c) => [`${c.ratePlanId}:${c.stayDate}`, c]));

  return {
    room: room.room,
    ratePlans: plans,
    days: dates.map((d) => {
      const inv = invMap.get(d);
      const defaultPlanId = plans[0]?.id;
      const cal = defaultPlanId ? calMap.get(`${defaultPlanId}:${d}`) : undefined;
      return {
        stayDate: d,
        totalRooms: inv?.totalRooms ?? room.room.totalUnits,
        bookedRooms: inv?.bookedRooms ?? 0,
        heldRooms: inv?.heldRooms ?? 0,
        availableRooms: inv
          ? Math.max(0, inv.totalRooms - inv.bookedRooms - inv.heldRooms)
          : room.room.totalUnits,
        isClosed: Boolean(inv?.isClosed || cal?.isClosed),
        minStay: inv?.minStay ?? cal?.minStay ?? 1,
        priceMinor: cal?.priceMinor ?? room.room.basePriceMinor,
      };
    }),
  };
}
