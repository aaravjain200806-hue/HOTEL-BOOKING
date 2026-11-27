import { NextRequest } from "next/server";
import { and, eq } from "drizzle-orm";
import {
  db,
  bookingPolicySnapshots,
  invoices,
  payments,
  properties,
  reservationGuests,
  reservationRooms,
  reservations,
} from "@/server/db";
import { getCurrentSession } from "@/server/auth/session";
import { jsonError, jsonOk } from "@/server/http/response";
import { AppError } from "@/server/security/errors";

export async function GET(req: NextRequest) {
  try {
    const ref = req.nextUrl.searchParams.get("ref")?.trim().toUpperCase();
    const email = req.nextUrl.searchParams.get("email")?.trim().toLowerCase();
    if (!ref) {
      throw new AppError("Booking reference is required.", 400, "REF_REQUIRED");
    }

    const session = await getCurrentSession();

    const [res] = await db
      .select()
      .from(reservations)
      .where(eq(reservations.bookingReference, ref))
      .limit(1);

    if (!res) {
      throw new AppError("Booking not found.", 404, "BOOKING_NOT_FOUND");
    }

    const ownsSession =
      session &&
      (res.userId === session.userId ||
        session.roles.includes("SUPER_ADMIN") ||
        session.partnerIds.includes(res.partnerId));
    const matchesGuestEmail = Boolean(email && res.guestEmail.toLowerCase() === email);

    if (!ownsSession && !matchesGuestEmail) {
      throw new AppError(
        "Provide the booking email address or sign in to view this voucher.",
        403,
        "FORBIDDEN"
      );
    }

    const [prop, roomLines, guests, policy, payRows, invoice] = await Promise.all([
      db.select().from(properties).where(eq(properties.id, res.propertyId)).limit(1),
      db.select().from(reservationRooms).where(eq(reservationRooms.reservationId, res.id)),
      db.select().from(reservationGuests).where(eq(reservationGuests.reservationId, res.id)),
      db.select().from(bookingPolicySnapshots).where(eq(bookingPolicySnapshots.reservationId, res.id)).limit(1),
      db.select().from(payments).where(eq(payments.reservationId, res.id)),
      db.select().from(invoices).where(and(eq(invoices.reservationId, res.id))).limit(1),
    ]);

    return jsonOk({
      reservation: res,
      property: prop[0] ?? null,
      rooms: roomLines,
      guests,
      policy: policy[0] ?? null,
      payments: payRows,
      invoice: invoice[0] ?? null,
    });
  } catch (err) {
    return jsonError(err);
  }
}
