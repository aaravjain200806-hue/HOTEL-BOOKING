import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import {
  db,
  bookingPolicySnapshots,
  consentRecords,
  customers,
  dataSubjectRequests,
  invoices,
  notificationPreferences,
  notifications,
  payments,
  properties,
  propertyImages,
  recentlyViewed,
  refunds,
  reservationModifications,
  reservationRooms,
  reservations,
  reviewReports,
  reviews,
  savedTravellers,
  supportTicketMessages,
  supportTickets,
  userProfiles,
  userSessions,
  users,
  wishlists,
} from "@/server/db";
import { AppError } from "@/server/security/errors";
import { recordAuditLog } from "@/server/security/audit";

export async function getCustomerProfileData(userId: string) {
  const [userRow] = await db
    .select({
      id: users.id,
      email: users.email,
      phone: users.phone,
      emailVerifiedAt: users.emailVerifiedAt,
      phoneVerifiedAt: users.phoneVerifiedAt,
      fullName: userProfiles.fullName,
      city: userProfiles.city,
      state: userProfiles.state,
      preferredCurrency: userProfiles.preferredCurrency,
    })
    .from(users)
    .leftJoin(userProfiles, eq(users.id, userProfiles.userId))
    .where(eq(users.id, userId))
    .limit(1);

  const [customer] = await db
    .select()
    .from(customers)
    .where(eq(customers.userId, userId))
    .limit(1);

  const travellers = customer
    ? await db
        .select()
        .from(savedTravellers)
        .where(eq(savedTravellers.customerId, customer.id))
    : [];

  const [prefs, wishlistRows, notifRows, dsrs, tickets] = await Promise.all([
    db
      .select()
      .from(notificationPreferences)
      .where(eq(notificationPreferences.userId, userId))
      .limit(1),
    db
      .select({
        propertyId: properties.id,
        slug: properties.slug,
        name: properties.name,
        city: properties.city,
        state: properties.state,
        avgRating: properties.avgRating,
        reviewCount: properties.reviewCount,
      })
      .from(wishlists)
      .innerJoin(properties, eq(wishlists.propertyId, properties.id))
      .where(eq(wishlists.userId, userId)),
    db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, userId))
      .orderBy(desc(notifications.createdAt))
      .limit(25),
    db
      .select()
      .from(dataSubjectRequests)
      .where(eq(dataSubjectRequests.userId, userId))
      .orderBy(desc(dataSubjectRequests.createdAt)),
    db
      .select()
      .from(supportTickets)
      .where(eq(supportTickets.userId, userId))
      .orderBy(desc(supportTickets.createdAt)),
  ]);

  return {
    user: userRow,
    customer,
    travellers,
    preferences: prefs[0] ?? null,
    wishlist: wishlistRows,
    notifications: notifRows,
    dataRequests: dsrs,
    tickets,
  };
}

export async function getCustomerReservations(userId: string) {
  const resRows = await db
    .select({
      reservation: reservations,
      propertyName: properties.name,
      propertySlug: properties.slug,
      propertyCity: properties.city,
      propertyAddress: properties.addressLine1,
      propertyPhone: properties.contactPhone,
    })
    .from(reservations)
    .innerJoin(properties, eq(reservations.propertyId, properties.id))
    .where(eq(reservations.userId, userId))
    .orderBy(desc(reservations.createdAt));

  const resIds = resRows.map((r) => r.reservation.id);
  if (resIds.length === 0) return [];

  const [rooms, policies, payRows, refundRows, invoiceRows, reviewRows, modRows] =
    await Promise.all([
      db.select().from(reservationRooms).where(inArray(reservationRooms.reservationId, resIds)),
      db.select().from(bookingPolicySnapshots).where(inArray(bookingPolicySnapshots.reservationId, resIds)),
      db.select().from(payments).where(inArray(payments.reservationId, resIds)),
      db.select().from(refunds).where(inArray(refunds.reservationId, resIds)),
      db.select().from(invoices).where(inArray(invoices.reservationId, resIds)),
      db.select().from(reviews).where(inArray(reviews.reservationId, resIds)),
      db.select().from(reservationModifications).where(inArray(reservationModifications.reservationId, resIds)),
    ]);

  return resRows.map((row) => ({
    ...row.reservation,
    propertyName: row.propertyName,
    propertySlug: row.propertySlug,
    propertyCity: row.propertyCity,
    propertyAddress: row.propertyAddress,
    propertyPhone: row.propertyPhone,
    rooms: rooms.filter((rm) => rm.reservationId === row.reservation.id),
    policy: policies.find((p) => p.reservationId === row.reservation.id) ?? null,
    payments: payRows.filter((p) => p.reservationId === row.reservation.id),
    refunds: refundRows.filter((rf) => rf.reservationId === row.reservation.id),
    invoice: invoiceRows.find((inv) => inv.reservationId === row.reservation.id) ?? null,
    review: reviewRows.find((rv) => rv.reservationId === row.reservation.id) ?? null,
    modifications: modRows.filter((m) => m.reservationId === row.reservation.id),
  }));
}

export async function publishVerifiedStayReview(input: {
  userId: string;
  reservationId: string;
  cleanlinessRating: number;
  locationRating: number;
  facilitiesRating: number;
  staffRating: number;
  valueRating: number;
  title: string;
  comment: string;
}) {
  const [res] = await db
    .select()
    .from(reservations)
    .where(and(eq(reservations.id, input.reservationId), eq(reservations.userId, input.userId)))
    .limit(1);

  if (!res) {
    throw new AppError("Reservation not found under your account.", 404, "RESERVATION_NOT_FOUND");
  }

  // Only completed stays (or confirmed stays whose checkout date has passed) can be reviewed
  const today = new Date().toISOString().slice(0, 10);
  const eligible =
    res.status === "COMPLETED" ||
    (["CONFIRMED", "MODIFIED"].includes(res.status) && res.checkOut <= today);

  if (!eligible) {
    throw new AppError(
      "Verified reviews can only be submitted after completing your stay.",
      400,
      "STAY_NOT_COMPLETED"
    );
  }

  const [customer] = await db
    .select()
    .from(customers)
    .where(eq(customers.userId, input.userId))
    .limit(1);

  if (!customer) {
    throw new AppError("Customer profile missing.", 400, "CUSTOMER_MISSING");
  }

  const avg =
    (input.cleanlinessRating +
      input.locationRating +
      input.facilitiesRating +
      input.staffRating +
      input.valueRating) /
    5;

  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ id: reviews.id })
      .from(reviews)
      .where(eq(reviews.reservationId, res.id))
      .limit(1);

    if (existing) {
      throw new AppError("You have already submitted a review for this stay.", 409, "REVIEW_EXISTS");
    }

    const [created] = await tx
      .insert(reviews)
      .values({
        reservationId: res.id,
        propertyId: res.propertyId,
        customerId: customer.id,
        userId: input.userId,
        cleanlinessRating: input.cleanlinessRating,
        locationRating: input.locationRating,
        facilitiesRating: input.facilitiesRating,
        staffRating: input.staffRating,
        valueRating: input.valueRating,
        overallRating: avg.toFixed(2),
        title: input.title.trim(),
        comment: input.comment.trim(),
        status: "PUBLISHED",
        isVerifiedStay: true,
      })
      .returning();

    // Recompute property rating from published verified reviews
    const agg = await tx
      .select({
        avgScore: sql<string>`COALESCE(ROUND(AVG(${reviews.overallRating})::numeric, 2), 0.00)::text`,
        total: sql<number>`COUNT(*)::int`,
      })
      .from(reviews)
      .where(and(eq(reviews.propertyId, res.propertyId), eq(reviews.status, "PUBLISHED")));

    await tx
      .update(properties)
      .set({
        avgRating: agg[0]?.avgScore ?? "0.00",
        reviewCount: agg[0]?.total ?? 0,
        updatedAt: new Date(),
      })
      .where(eq(properties.id, res.propertyId));

    return created;
  });
}

export async function recordPropertyView(params: {
  propertyId: string;
  userId?: string | null;
  sessionKey?: string | null;
}) {
  if (!params.userId && !params.sessionKey) return;
  await db.insert(recentlyViewed).values({
    propertyId: params.propertyId,
    userId: params.userId ?? null,
    sessionKey: params.sessionKey ?? null,
  });
}

export async function createSupportTicketRecord(input: {
  userId?: string | null;
  category: string;
  priority: string;
  reservationId?: string | null;
  propertyId?: string | null;
  subject: string;
  description: string;
}) {
  const ticketNumber = `TKT-${new Date().getUTCFullYear()}-${Math.random()
    .toString(36)
    .slice(2, 7)
    .toUpperCase()}`;

  const [created] = await db
    .insert(supportTickets)
    .values({
      ticketNumber,
      userId: input.userId ?? null,
      reservationId: input.reservationId ?? null,
      propertyId: input.propertyId ?? null,
      category: input.category,
      priority: input.priority,
      status: "OPEN",
      subject: input.subject.trim(),
      description: input.description.trim(),
    })
    .returning();

  await db.insert(supportTicketMessages).values({
    ticketId: created.id,
    senderUserId: input.userId ?? null,
    senderRole: input.userId ? "CUSTOMER" : "GUEST",
    message: input.description.trim(),
  });

  return created;
}

export async function submitDataSubjectRequest(input: {
  userId: string;
  requestType: "ACCESS_EXPORT" | "CORRECTION" | "ERASURE";
  notes?: string;
}) {
  const [req] = await db
    .insert(dataSubjectRequests)
    .values({
      userId: input.userId,
      requestType: input.requestType,
      status: input.requestType === "ACCESS_EXPORT" ? "COMPLETED" : "SUBMITTED",
      notes: input.notes?.trim() || null,
      resolvedAt: input.requestType === "ACCESS_EXPORT" ? new Date() : null,
    })
    .returning();

  await recordAuditLog({
    actorUserId: input.userId,
    actorRole: "CUSTOMER",
    entityType: "DATA_SUBJECT_REQUEST",
    entityId: req.id,
    action: `DPDP_${input.requestType}`,
  });

  if (input.requestType === "ERASURE") {
    // Flag account for DPDP erasure workflow while preserving mandatory GST/statutory reservation ledger records
    await db
      .update(users)
      .set({ status: "DELETION_PENDING", updatedAt: new Date() })
      .where(eq(users.id, input.userId));
    await db
      .update(userSessions)
      .set({ revokedAt: new Date() })
      .where(eq(userSessions.userId, input.userId));
  }

  return req;
}

export async function exportPersonalDataPackage(userId: string) {
  const [profile, bookingData, consents] = await Promise.all([
    getCustomerProfileData(userId),
    getCustomerReservations(userId),
    db.select().from(consentRecords).where(eq(consentRecords.userId, userId)),
  ]);

  return {
    exportedAt: new Date().toISOString(),
    legalFramework: "Digital Personal Data Protection Act, 2023 (India)",
    account: profile.user,
    savedTravellers: profile.travellers,
    notificationPreferences: profile.preferences,
    consentHistory: consents,
    reservations: bookingData.map((b) => ({
      bookingReference: b.bookingReference,
      propertyName: b.propertyName,
      checkIn: b.checkIn,
      checkOut: b.checkOut,
      status: b.status,
      totalPayableMinor: b.totalPayableMinor,
    })),
  };
}
