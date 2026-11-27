import { NextRequest } from "next/server";
import { z } from "zod";
import { roomTypeSchema } from "@/lib/validation/schemas";
import { requireRoles } from "@/server/auth/session";
import { createPartnerRoomType } from "@/server/services/partner.service";
import { jsonError, jsonOk, parseJsonBody } from "@/server/http/response";
import { AppError } from "@/server/security/errors";

const extendedRoomSchema = roomTypeSchema.extend({
  imageUrl: z.string().max(400).optional(),
});

export async function POST(req: NextRequest) {
  try {
    const session = await requireRoles(["PARTNER_OWNER", "PARTNER_MANAGER", "SUPER_ADMIN"]);
    const partnerId = session.partnerIds[0];
    if (!partnerId) {
      throw new AppError("Partner organization required.", 400, "PARTNER_REQUIRED");
    }
    const body = await parseJsonBody(req, extendedRoomSchema);
    const created = await createPartnerRoomType(partnerId, session.userId, body);
    return jsonOk(created, 201);
  } catch (err) {
    return jsonError(err);
  }
}
