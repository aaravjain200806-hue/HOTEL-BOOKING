import { NextRequest } from "next/server";
import { z } from "zod";
import { validateAndCalculateCoupon } from "@/server/services/pricing.service";
import { getCurrentSession } from "@/server/auth/session";
import { enforceRateLimit, jsonError, jsonOk, parseJsonBody } from "@/server/http/response";

const schema = z.object({
  code: z.string().trim().min(2).max(40),
  propertyId: z.string().uuid(),
  subtotalMinor: z.number().int().min(1),
});

export async function POST(req: NextRequest) {
  try {
    enforceRateLimit(req, "coupons:validate", 30, 60_000);
    const body = await parseJsonBody(req, schema);
    const session = await getCurrentSession();
    const result = await validateAndCalculateCoupon({
      ...body,
      userId: session?.userId ?? null,
    });
    return jsonOk(result);
  } catch (err) {
    return jsonError(err);
  }
}
