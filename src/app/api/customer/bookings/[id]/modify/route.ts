import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { db, reservations } from "@/server/db";
import { bookingModificationSchema } from "@/lib/validation/schemas";
import { requireSession } from "@/server/auth/session";
import { modifyReservationDatesOrRooms } from "@/server/services/booking.service";
import { jsonError, jsonOk, parseJsonBody } from "@/server/http/response";
import { AppError } from "@/server/security/errors";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireSession();
    const { id } = await context.params;
    const body = await parseJsonBody(req, bookingModificationSchema);

    const [res] = await db
      .select({ userId: reservations.userId })
      .from(reservations)
      .where(eq(reservations.id, id))
      .limit(1);

    if (!res) throw new AppError("Reservation not found.", 404, "NOT_FOUND");
    if (res.userId !== session.userId && !session.roles.includes("SUPER_ADMIN")) {
      throw new AppError("Forbidden", 403, "FORBIDDEN");
    }

    const result = await modifyReservationDatesOrRooms({
      reservationId: id,
      actorUserId: session.userId,
      ...body,
    });

    return jsonOk(result);
  } catch (err) {
    return jsonError(err);
  }
}
