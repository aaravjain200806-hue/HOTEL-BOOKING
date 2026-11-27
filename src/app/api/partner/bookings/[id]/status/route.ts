import { NextRequest } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db, reservations } from "@/server/db";
import { requireRoles } from "@/server/auth/session";
import { jsonError, jsonOk, parseJsonBody } from "@/server/http/response";
import { AppError } from "@/server/security/errors";
import { recordAuditLog } from "@/server/security/audit";

const schema = z.object({
  status: z.enum(["COMPLETED", "NO_SHOW"]),
  note: z.string().trim().max(300).optional(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireRoles(["PARTNER_OWNER", "PARTNER_MANAGER", "SUPER_ADMIN"]);
    const { id } = await context.params;
    const body = await parseJsonBody(req, schema);

    const [res] = await db
      .select()
      .from(reservations)
      .where(eq(reservations.id, id))
      .limit(1);

    if (!res) throw new AppError("Reservation not found.", 404, "NOT_FOUND");
    if (!session.roles.includes("SUPER_ADMIN") && !session.partnerIds.includes(res.partnerId)) {
      throw new AppError("Partner access denied.", 403, "FORBIDDEN");
    }
    if (!["CONFIRMED", "MODIFIED"].includes(res.status)) {
      throw new AppError("Status update allowed only for active confirmed reservations.", 400, "INVALID_TRANSITION");
    }

    const [updated] = await db
      .update(reservations)
      .set({ status: body.status, updatedAt: new Date() })
      .where(and(eq(reservations.id, res.id)))
      .returning();

    await recordAuditLog({
      actorUserId: session.userId,
      actorRole: "PARTNER_OWNER",
      entityType: "RESERVATION",
      entityId: res.id,
      action: `PARTNER_STATUS_${body.status}`,
      previousState: { status: res.status },
      newState: { status: body.status, note: body.note },
    });

    return jsonOk({ reservation: updated });
  } catch (err) {
    return jsonError(err);
  }
}
