import { NextRequest } from "next/server";
import { z } from "zod";
import { partnerPropertySchema } from "@/lib/validation/schemas";
import { requireRoles } from "@/server/auth/session";
import { createOrUpdatePartnerProperty } from "@/server/services/partner.service";
import { jsonError, jsonOk, parseJsonBody } from "@/server/http/response";
import { AppError } from "@/server/security/errors";

const extendedSchema = partnerPropertySchema.extend({
  propertyId: z.string().uuid().optional(),
  submitForApproval: z.boolean().optional(),
});

export async function POST(req: NextRequest) {
  try {
    const session = await requireRoles(["PARTNER_OWNER", "PARTNER_MANAGER", "SUPER_ADMIN"]);
    const partnerId = session.partnerIds[0];
    if (!partnerId) {
      throw new AppError("Complete partner registration first.", 400, "PARTNER_REQUIRED");
    }
    const body = await parseJsonBody(req, extendedSchema);
    const property = await createOrUpdatePartnerProperty(partnerId, session.userId, body);
    return jsonOk({ property }, body.propertyId ? 200 : 201);
  } catch (err) {
    return jsonError(err);
  }
}
