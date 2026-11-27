import { NextRequest } from "next/server";
import { partnerOnboardingSchema } from "@/lib/validation/schemas";
import { requireSession } from "@/server/auth/session";
import { onboardPartnerOrganization } from "@/server/services/partner.service";
import { jsonError, jsonOk, parseJsonBody } from "@/server/http/response";

export async function POST(req: NextRequest) {
  try {
    const session = await requireSession();
    const body = await parseJsonBody(req, partnerOnboardingSchema);
    const partner = await onboardPartnerOrganization(session.userId, body);
    return jsonOk({ partner }, 201);
  } catch (err) {
    return jsonError(err);
  }
}
