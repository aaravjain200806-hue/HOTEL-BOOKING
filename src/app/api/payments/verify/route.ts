import { NextRequest } from "next/server";
import { z } from "zod";
import { verifyClientPaymentAndConfirm } from "@/server/services/booking.service";
import { getCurrentSession } from "@/server/auth/session";
import { enforceRateLimit, jsonError, jsonOk, parseJsonBody } from "@/server/http/response";

const schema = z.object({
  reservationId: z.string().uuid(),
  providerOrderId: z.string().min(4),
  providerPaymentId: z.string().min(4),
  signature: z.string().min(16),
});

export async function POST(req: NextRequest) {
  try {
    enforceRateLimit(req, "payments:verify", 30, 60_000);
    const body = await parseJsonBody(req, schema);
    const session = await getCurrentSession();
    const result = await verifyClientPaymentAndConfirm({
      ...body,
      actorUserId: session?.userId ?? null,
    });
    return jsonOk(result);
  } catch (err) {
    return jsonError(err);
  }
}
