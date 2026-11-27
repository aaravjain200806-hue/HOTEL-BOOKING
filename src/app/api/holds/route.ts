import { NextRequest } from "next/server";
import { createHoldSchema } from "@/lib/validation/schemas";
import { createAtomicInventoryHold } from "@/server/services/availability.service";
import { getCurrentSession } from "@/server/auth/session";
import { enforceRateLimit, jsonError, jsonOk, parseJsonBody } from "@/server/http/response";

export async function POST(req: NextRequest) {
  try {
    enforceRateLimit(req, "holds:create", 30, 60_000);
    const body = await parseJsonBody(req, createHoldSchema);
    const session = await getCurrentSession();

    const hold = await createAtomicInventoryHold({
      ...body,
      userId: session?.userId ?? null,
      customerId: session?.customerId ?? null,
    });

    return jsonOk({ hold }, 201);
  } catch (err) {
    return jsonError(err);
  }
}
