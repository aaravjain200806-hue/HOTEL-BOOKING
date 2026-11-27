import { NextRequest } from "next/server";
import { processPaymentWebhook } from "@/server/services/booking.service";
import { jsonError, jsonOk } from "@/server/http/response";
import { AppError } from "@/server/security/errors";

export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.text();
    const signatureHeader =
      req.headers.get("x-razorpay-signature") ||
      req.headers.get("x-sandbox-signature") ||
      "";

    let parsed: {
      eventId?: string;
      event?: string;
      payload?: {
        payment?: {
          entity?: {
            id?: string;
            order_id?: string;
            error_description?: string;
          };
        };
      };
    };

    try {
      parsed = JSON.parse(rawBody);
    } catch {
      throw new AppError("Invalid webhook JSON payload.", 400, "INVALID_WEBHOOK_PAYLOAD");
    }

    const entity = parsed.payload?.payment?.entity;
    const providerEventId =
      parsed.eventId ||
      req.headers.get("x-razorpay-event-id") ||
      `${parsed.event || "unknown"}:${entity?.order_id || ""}:${entity?.id || ""}`;

    if (!parsed.event || !entity?.order_id) {
      throw new AppError("Missing required webhook event fields.", 400, "INVALID_WEBHOOK_SCHEMA");
    }

    const outcome = await processPaymentWebhook({
      rawBody,
      signatureHeader,
      providerEventId,
      eventType: parsed.event,
      providerOrderId: entity.order_id,
      providerPaymentId: entity.id,
      failureReason: entity.error_description,
    });

    return jsonOk(outcome);
  } catch (err) {
    return jsonError(err);
  }
}
