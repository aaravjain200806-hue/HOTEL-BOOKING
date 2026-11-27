import { NextRequest } from "next/server";
import { z } from "zod";
import { jsonOk, jsonError, parseJsonBody, enforceRateLimit } from "@/server/http/response";
import { requireRoles } from "@/server/auth/session";
import { generatePartnerSettlementBatch } from "@/server/services/admin.service";

const generateSettlementSchema = z.object({
  partnerId: z.string().uuid(),
  periodStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  periodEnd: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export async function POST(req: NextRequest) {
  try {
    enforceRateLimit(req, "admin:settlement-generate", 20, 60_000);
    const session = await requireRoles(["SUPER_ADMIN"]);
    const body = await parseJsonBody(req, generateSettlementSchema);
    const settlement = await generatePartnerSettlementBatch({
      partnerId: body.partnerId,
      periodStart: body.periodStart,
      periodEnd: body.periodEnd,
      adminUserId: session.userId,
    });
    return jsonOk(settlement, 201);
  } catch (err) {
    return jsonError(err);
  }
}
