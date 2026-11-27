import { NextRequest } from "next/server";
import { z } from "zod";
import { jsonOk, jsonError, parseJsonBody, enforceRateLimit } from "@/server/http/response";
import { requireRoles } from "@/server/auth/session";
import { markSettlementPaid } from "@/server/services/admin.service";

const markPaidSchema = z.object({
  payoutBankReference: z.string().min(4).max(100),
});

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    enforceRateLimit(req, "admin:settlement-mark-paid", 20, 60_000);
    const session = await requireRoles(["SUPER_ADMIN"]);
    const { id } = await params;
    const body = await parseJsonBody(req, markPaidSchema);
    const updated = await markSettlementPaid({
      settlementId: id,
      payoutBankReference: body.payoutBankReference,
      adminUserId: session.userId,
    });
    return jsonOk(updated);
  } catch (err) {
    return jsonError(err);
  }
}
