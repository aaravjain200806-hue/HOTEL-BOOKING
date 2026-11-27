import { NextRequest } from "next/server";
import { z } from "zod";
import { jsonOk, jsonError, parseJsonBody, enforceRateLimit } from "@/server/http/response";
import { requireRoles } from "@/server/auth/session";
import { adminReviewPartnerStatus } from "@/server/services/admin.service";

const reviewPartnerSchema = z.object({
  decision: z.enum(["APPROVED", "REJECTED", "SUSPENDED", "UNDER_REVIEW"]),
  notes: z.string().max(1000).optional(),
});

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    enforceRateLimit(req, "admin:partner-review", 30, 60_000);
    const session = await requireRoles(["SUPER_ADMIN"]);
    const { id } = await params;
    const body = await parseJsonBody(req, reviewPartnerSchema);
    const updated = await adminReviewPartnerStatus({
      partnerId: id,
      adminUserId: session.userId,
      decision: body.decision,
      notes: body.notes,
    });
    return jsonOk(updated);
  } catch (err) {
    return jsonError(err);
  }
}
