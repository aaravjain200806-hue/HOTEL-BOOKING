import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { db, payments } from "@/server/db";
import { sandboxPaymentAdapter } from "@/server/integrations/payments";
import { enforceRateLimit, jsonError, jsonOk, parseJsonBody } from "@/server/http/response";
import { AppError } from "@/server/security/errors";

const schema = z.object({
  reservationId: z.string().uuid(),
  providerOrderId: z.string().min(4),
});

/**
 * Generates an HMAC-signed test payment payload ONLY when PAYMENT_PROVIDER="sandbox".
 * In live Razorpay mode this endpoint returns 403 so production callbacks must come from Razorpay.
 */
export async function POST(req: NextRequest) {
  try {
    enforceRateLimit(req, "payments:sandbox_sign", 20, 60_000);
    if ((process.env.PAYMENT_PROVIDER || "sandbox").toLowerCase() !== "sandbox") {
      throw new AppError(
        "Sandbox callback signing is disabled in live gateway mode.",
        403,
        "SANDBOX_DISABLED"
      );
    }

    const body = await parseJsonBody(req, schema);
    const [payment] = await db
      .select()
      .from(payments)
      .where(eq(payments.providerOrderId, body.providerOrderId))
      .limit(1);

    if (!payment || payment.reservationId !== body.reservationId || payment.provider !== "SANDBOX") {
      throw new AppError("Sandbox payment order not found.", 404, "ORDER_NOT_FOUND");
    }

    const providerPaymentId = `pay_sbx_${crypto.randomBytes(8).toString("hex")}`;
    const signature = sandboxPaymentAdapter.signSandboxCallback(
      body.providerOrderId,
      providerPaymentId
    );

    return jsonOk({
      providerOrderId: body.providerOrderId,
      providerPaymentId,
      signature,
    });
  } catch (err) {
    return jsonError(err);
  }
}
