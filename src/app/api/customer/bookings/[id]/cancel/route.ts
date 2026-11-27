import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { db, reservations } from "@/server/db";
import { cancellationSchema } from "@/lib/validation/schemas";
import { requireSession } from "@/server/auth/session";
import { cancelReservationAndInitiateRefund } from "@/server/services/booking.service";
import { jsonError, jsonOk, parseJsonBody } from "@/server/http/response";
import { AppError } from "@/server/security/errors";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireSession();
    const { id } = await context.params;
    const body = await parseJsonBody(req, cancellationSchema);

    const [res] = await db
      .select({ userId: reservations.userId, partnerId: reservations.partnerId })
      .from(reservations)
      .where(eq(reservations.id, id))
      .limit(1);

    if (!res) throw new AppError("Reservation not found.", 404, "NOT_FOUND");
    const isAdmin = session.roles.includes("SUPER_ADMIN");
    const isPartner = session.partnerIds.includes(res.partnerId);
    if (res.userId !== session.userId && !isAdmin && !isPartner) {
      throw new AppError("Forbidden", 403, "FORBIDDEN");
    }

    const result = await cancelReservationAndInitiateRefund({
      reservationId: id,
      actorUserId: session.userId,
      actorRole: isAdmin ? "SUPER_ADMIN" : isPartner ? "PARTNER_OWNER" : "CUSTOMER",
      reason: body.reason,
    });

    return jsonOk(result);
  } catch (err) {
    return jsonError(err);
  }
}
