import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import {
  db,
  auditLogs,
  commissionRules,
  coupons,
  customers,
  partnerSettlements,
  partners,
  payments,
  platformSettings,
  properties,
  propertyDocuments,
  refunds,
  reservations,
  reviewReports,
  reviews,
  settlementItems,
  supportTicketMessages,
  supportTickets,
  userProfiles,
  users,
} from "@/server/db";
import { AppError } from "@/server/security/errors";
import { recordAuditLog } from "@/server/security/audit";
import { dispatchNotification } from "@/server/integrations/notifications";

export async function getAdminPlatformDashboard() {
  const [
    customerStats,
    propertyRows,
    bookingRows,
    paymentRows,
    refundRows,
    settlementRows,
    partnerRows,
    couponRows,
    commissionRows,
    ticketRows,
    reviewReportRows,
    auditRows,
    settingsRows,
  ] = await Promise.all([
    db.select({ count: sql<number>`count(*)::int` }).from(customers).where(isNull(customers.deletedAt)),
    db
      .select({
        id: properties.id,
        name: properties.name,
        city: properties.city,
        state: properties.state,
        propertyType: properties.propertyType,
        status: properties.status,
        isVerified: properties.isVerified,
        partnerId: properties.partnerId,
        createdAt: properties.createdAt,
      })
      .from(properties)
      .where(isNull(properties.deletedAt))
      .orderBy(desc(properties.createdAt)),
    db.select().from(reservations).orderBy(desc(reservations.createdAt)).limit(100),
    db.select().from(payments).orderBy(desc(payments.createdAt)).limit(100),
    db.select().from(refunds).orderBy(desc(refunds.createdAt)).limit(100),
    db.select().from(partnerSettlements).orderBy(desc(partnerSettlements.createdAt)),
    db.select().from(partners).where(isNull(partners.deletedAt)).orderBy(desc(partners.createdAt)),
    db.select().from(coupons).orderBy(desc(coupons.createdAt)),
    db.select().from(commissionRules).orderBy(desc(commissionRules.createdAt)),
    db.select().from(supportTickets).orderBy(desc(supportTickets.createdAt)).limit(50),
    db.select().from(reviewReports).orderBy(desc(reviewReports.createdAt)).limit(30),
    db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(60),
    db.select().from(platformSettings),
  ]);

  const approvedProps = propertyRows.filter((p) => p.status === "APPROVED").length;
  const pendingProps = propertyRows.filter((p) =>
    ["SUBMITTED", "UNDER_REVIEW"].includes(p.status)
  ).length;
  const confirmedBookings = bookingRows.filter((b) =>
    ["CONFIRMED", "MODIFIED", "COMPLETED"].includes(b.status)
  );
  const cancelledBookings = bookingRows.filter((b) => b.status === "CANCELLED");

  const grossBookingMinor = confirmedBookings.reduce((s, r) => s + r.totalPayableMinor, 0);
  const platformCommissionMinor = confirmedBookings.reduce((s, r) => s + r.commissionMinor, 0);
  const totalRefundsMinor = refundRows.reduce((s, r) => s + r.amountMinor, 0);
  const pendingPayoutsMinor = settlementRows
    .filter((s) => s.status === "PENDING" || s.status === "PROCESSING")
    .reduce((s, r) => s + r.netPayableMinor, 0);
  const paymentFailures = paymentRows.filter((p) => p.status === "FAILED").length;

  const docs = await db
    .select()
    .from(propertyDocuments)
    .orderBy(desc(propertyDocuments.createdAt))
    .limit(50);

  const customerList = await db
    .select({
      id: users.id,
      email: users.email,
      phone: users.phone,
      status: users.status,
      fullName: userProfiles.fullName,
      createdAt: users.createdAt,
    })
    .from(users)
    .leftJoin(userProfiles, eq(users.id, userProfiles.userId))
    .where(isNull(users.deletedAt))
    .orderBy(desc(users.createdAt))
    .limit(50);

  return {
    kpis: {
      registeredCustomers: customerStats[0]?.count ?? 0,
      registeredProperties: propertyRows.length,
      approvedProperties: approvedProps,
      pendingProperties: pendingProps,
      totalBookings: bookingRows.length,
      confirmedBookings: confirmedBookings.length,
      cancelledBookings: cancelledBookings.length,
      grossBookingMinor,
      platformCommissionMinor,
      totalRefundsMinor,
      pendingPayoutsMinor,
      paymentFailures,
    },
    properties: propertyRows,
    partners: partnerRows,
    documents: docs,
    bookings: bookingRows,
    payments: paymentRows,
    refunds: refundRows,
    settlements: settlementRows,
    coupons: couponRows,
    commissionRules: commissionRows,
    tickets: ticketRows,
    reviewReports: reviewReportRows,
    customers: customerList,
    auditLogs: auditRows,
    settings: settingsRows,
  };
}

export async function adminReviewPropertyStatus(input: {
  propertyId: string;
  adminUserId: string;
  decision: "APPROVED" | "REJECTED" | "SUSPENDED" | "UNDER_REVIEW";
  reason?: string;
}) {
  const [existing] = await db
    .select()
    .from(properties)
    .where(eq(properties.id, input.propertyId))
    .limit(1);

  if (!existing) throw new AppError("Property not found.", 404, "PROPERTY_NOT_FOUND");

  const isApproved = input.decision === "APPROVED";
  const [updated] = await db
    .update(properties)
    .set({
      status: input.decision,
      isVerified: isApproved,
      approvedAt: isApproved ? new Date() : existing.approvedAt,
      approvedBy: isApproved ? input.adminUserId : existing.approvedBy,
      suspensionReason:
        input.decision === "SUSPENDED" || input.decision === "REJECTED"
          ? input.reason || "Compliance verification required"
          : null,
      updatedAt: new Date(),
    })
    .where(eq(properties.id, existing.id))
    .returning();

  await recordAuditLog({
    actorUserId: input.adminUserId,
    actorRole: "SUPER_ADMIN",
    entityType: "PROPERTY",
    entityId: existing.id,
    action: `PROPERTY_STATUS_${input.decision}`,
    previousState: { status: existing.status, isVerified: existing.isVerified },
    newState: { status: updated.status, isVerified: updated.isVerified, reason: input.reason },
  });

  return updated;
}

export async function adminReviewPartnerStatus(input: {
  partnerId: string;
  adminUserId: string;
  decision: "APPROVED" | "REJECTED" | "SUSPENDED" | "UNDER_REVIEW";
  notes?: string;
}) {
  const [existing] = await db
    .select()
    .from(partners)
    .where(eq(partners.id, input.partnerId))
    .limit(1);

  if (!existing) throw new AppError("Partner not found.", 404, "PARTNER_NOT_FOUND");

  const [updated] = await db
    .update(partners)
    .set({
      status: input.decision,
      verificationNotes: input.notes ?? existing.verificationNotes,
      verifiedBy: input.decision === "APPROVED" ? input.adminUserId : existing.verifiedBy,
      verifiedAt: input.decision === "APPROVED" ? new Date() : existing.verifiedAt,
      updatedAt: new Date(),
    })
    .where(eq(partners.id, existing.id))
    .returning();

  await recordAuditLog({
    actorUserId: input.adminUserId,
    actorRole: "SUPER_ADMIN",
    entityType: "PARTNER",
    entityId: existing.id,
    action: `PARTNER_STATUS_${input.decision}`,
    previousState: { status: existing.status },
    newState: { status: updated.status, notes: input.notes },
  });

  return updated;
}

export async function generatePartnerSettlementBatch(input: {
  partnerId: string;
  periodStart: string;
  periodEnd: string;
  adminUserId: string;
}) {
  return db.transaction(async (tx) => {
    // Find confirmed/completed reservations for this partner not yet settled
    const alreadySettled = await tx
      .select({ reservationId: settlementItems.reservationId })
      .from(settlementItems);
    const settledSet = new Set(alreadySettled.map((s) => s.reservationId));

    const eligible = await tx
      .select()
      .from(reservations)
      .where(
        and(
          eq(reservations.partnerId, input.partnerId),
          inArray(reservations.status, ["CONFIRMED", "MODIFIED", "COMPLETED"])
        )
      );

    const unsettled = eligible.filter(
      (r) => !settledSet.has(r.id) && r.checkIn >= input.periodStart && r.checkIn <= input.periodEnd
    );

    if (unsettled.length === 0) {
      throw new AppError(
        "No unsettled eligible reservations found in this period.",
        400,
        "NOTHING_TO_SETTLE"
      );
    }

    const grossBookingMinor = unsettled.reduce((s, r) => s + r.totalPayableMinor, 0);
    const commissionMinor = unsettled.reduce((s, r) => s + r.commissionMinor, 0);
    const netPayableMinor = unsettled.reduce((s, r) => s + r.netPartnerSettlementMinor, 0);

    const ref = `STL-${new Date().getUTCFullYear()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
    const [settlement] = await tx
      .insert(partnerSettlements)
      .values({
        settlementReference: ref,
        partnerId: input.partnerId,
        periodStart: input.periodStart,
        periodEnd: input.periodEnd,
        grossBookingMinor,
        commissionMinor,
        refundsDeductedMinor: 0,
        netPayableMinor,
        status: "PENDING",
      })
      .returning();

    await tx.insert(settlementItems).values(
      unsettled.map((r) => ({
        settlementId: settlement.id,
        reservationId: r.id,
        grossMinor: r.totalPayableMinor,
        commissionMinor: r.commissionMinor,
        refundMinor: 0,
        netMinor: r.netPartnerSettlementMinor,
      }))
    );

    await recordAuditLog(
      {
        actorUserId: input.adminUserId,
        actorRole: "SUPER_ADMIN",
        entityType: "PARTNER_SETTLEMENT",
        entityId: settlement.id,
        action: "SETTLEMENT_BATCH_GENERATED",
        newState: { ref, bookingsCount: unsettled.length, netPayableMinor },
      },
      tx
    );

    return settlement;
  });
}

export async function markSettlementPaid(input: {
  settlementId: string;
  payoutBankReference: string;
  adminUserId: string;
}) {
  const [updated] = await db
    .update(partnerSettlements)
    .set({
      status: "PAID",
      payoutBankReference: input.payoutBankReference.trim(),
      paidAt: new Date(),
      reconciledBy: input.adminUserId,
      updatedAt: new Date(),
    })
    .where(eq(partnerSettlements.id, input.settlementId))
    .returning();

  if (!updated) throw new AppError("Settlement not found.", 404, "SETTLEMENT_NOT_FOUND");

  await recordAuditLog({
    actorUserId: input.adminUserId,
    actorRole: "SUPER_ADMIN",
    entityType: "PARTNER_SETTLEMENT",
    entityId: updated.id,
    action: "SETTLEMENT_MARKED_PAID",
    newState: { payoutBankReference: input.payoutBankReference },
  });

  return updated;
}

export async function updateTicketAdmin(input: {
  ticketId: string;
  adminUserId: string;
  status: "OPEN" | "IN_PROGRESS" | "WAITING_CUSTOMER" | "RESOLVED" | "CLOSED";
  priority?: "LOW" | "MEDIUM" | "HIGH" | "URGENT";
  resolutionSummary?: string;
  replyMessage?: string;
}) {
  const [ticket] = await db
    .select()
    .from(supportTickets)
    .where(eq(supportTickets.id, input.ticketId))
    .limit(1);

  if (!ticket) throw new AppError("Support ticket not found.", 404, "TICKET_NOT_FOUND");

  const [updated] = await db
    .update(supportTickets)
    .set({
      status: input.status,
      priority: input.priority ?? ticket.priority,
      assignedAdminId: input.adminUserId,
      resolutionSummary: input.resolutionSummary ?? ticket.resolutionSummary,
      resolvedAt:
        input.status === "RESOLVED" || input.status === "CLOSED"
          ? new Date()
          : ticket.resolvedAt,
      updatedAt: new Date(),
    })
    .where(eq(supportTickets.id, ticket.id))
    .returning();

  if (input.replyMessage?.trim()) {
    await db.insert(supportTicketMessages).values({
      ticketId: ticket.id,
      senderUserId: input.adminUserId,
      senderRole: "SUPER_ADMIN",
      message: input.replyMessage.trim(),
    });
  }

  if (ticket.userId) {
    await dispatchNotification({
      userId: ticket.userId,
      channel: "EMAIL",
      eventType: "SUPPORT_TICKET_UPDATED",
      subject: `Update on Ticket ${ticket.ticketNumber}: ${ticket.subject}`,
      bodyText: `Your support request ${ticket.ticketNumber} status is now ${input.status}. ${input.replyMessage || input.resolutionSummary || ""}`,
      isTransactional: true,
    });
  }

  await recordAuditLog({
    actorUserId: input.adminUserId,
    actorRole: "SUPER_ADMIN",
    entityType: "SUPPORT_TICKET",
    entityId: ticket.id,
    action: "TICKET_UPDATED",
    previousState: { status: ticket.status },
    newState: { status: updated.status },
  });

  return updated;
}
