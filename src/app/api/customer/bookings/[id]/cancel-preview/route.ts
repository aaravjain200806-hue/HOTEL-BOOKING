import { eq } from "drizzle-orm";
import { db, reservations } from "@/server/db";
import { requireSession } from "@/server/auth/session";
import { getCancellationPreview } from "@/server/services/booking.service";
import { jsonError, jsonOk } from "@/server/http/response";
import { AppError } from "@/server/security/errors";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireSession();
    const { id } = await context.params;
    const [res] = await db
      .select({ userId: reservations.userId, partnerId: reservations.partnerId })
      .from(reservations)
      .where(eq(reservations.id, id))
      .limit(1);

    if (!res) throw new AppError("Reservation not found.", 404, "NOT_FOUND");
    const allowed =
      res.userId === session.userId ||
      session.roles.includes("SUPER_ADMIN") ||
      session.partnerIds.includes(res.partnerId);
    if (!allowed) throw new AppError("Forbidden", 403, "FORBIDDEN");

    const preview = await getCancellationPreview(id);
    return jsonOk({ preview });
  } catch (err) {
    return jsonError(err);
  }
}
