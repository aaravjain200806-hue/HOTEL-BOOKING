import { NextRequest } from "next/server";
import { z } from "zod";
import { markPaymentFailed } from "@/server/services/booking.service";
import { getCurrentSession } from "@/server/auth/session";
import { jsonError, jsonOk, parseJsonBody } from "@/server/http/response";

const schema = z.object({
  reservationId: z.string().uuid(),
  providerOrderId: z.string().min(4),
  reason: z.string().trim().min(2).max(240),
});

export async function POST(req: NextRequest) {
  try {
    const body = await parseJsonBody(req, schema);
    const session = await getCurrentSession();
    await markPaymentFailed({
      ...body,
      actorUserId: session?.userId ?? null,
    });
    return jsonOk({ failed: true });
  } catch (err) {
    return jsonError(err);
  }
}
