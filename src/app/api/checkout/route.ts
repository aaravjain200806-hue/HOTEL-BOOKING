import { NextRequest } from "next/server";
import { checkoutConfirmSchema } from "@/lib/validation/schemas";
import { initiateCheckoutFromHold } from "@/server/services/booking.service";
import { getCurrentSession } from "@/server/auth/session";
import { enforceRateLimit, jsonError, jsonOk, parseJsonBody } from "@/server/http/response";
import { getClientIp } from "@/server/security/rate-limit";

export async function POST(req: NextRequest) {
  try {
    enforceRateLimit(req, "checkout:create", 25, 60_000);
    const body = await parseJsonBody(req, checkoutConfirmSchema);
    const session = await getCurrentSession();

    const result = await initiateCheckoutFromHold({
      ...body,
      userId: session?.userId ?? null,
      customerId: session?.customerId ?? null,
      ipAddress: getClientIp(req),
    });

    return jsonOk(result, 201);
  } catch (err) {
    return jsonError(err);
  }
}
