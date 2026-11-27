import crypto from "node:crypto";
import { signHmacSha256, verifyHmacSha256 } from "@/server/security/crypto";
import { AppError } from "@/server/security/errors";

export type PaymentProviderName = "SANDBOX" | "RAZORPAY";

export interface PaymentOrderCreateInput {
  reservationId: string;
  bookingReference: string;
  amountMinor: number;
  currencyCode: string;
  method: string;
  customerEmail: string;
  customerPhone: string;
}

export interface PaymentOrderResult {
  provider: PaymentProviderName;
  providerOrderId: string;
  checkoutOptions: {
    mode: "sandbox" | "razorpay";
    keyId?: string;
    orderId: string;
    amountMinor: number;
    currencyCode: string;
    notice: string;
  };
}

export interface PaymentVerificationInput {
  provider: PaymentProviderName;
  providerOrderId: string;
  providerPaymentId: string;
  signature: string;
}

export interface RefundResult {
  providerRefundId: string;
  status: "INITIATED" | "PROCESSED";
  instant: boolean;
}

export interface PaymentGatewayAdapter {
  readonly providerName: PaymentProviderName;
  createOrder(input: PaymentOrderCreateInput): Promise<PaymentOrderResult>;
  verifyClientCallback(input: PaymentVerificationInput): boolean;
  verifyWebhookSignature(rawBody: string, signatureHeader: string): boolean;
  initiateRefund(input: {
    providerPaymentId: string;
    amountMinor: number;
    reason: string;
  }): Promise<RefundResult>;
}

class SandboxPaymentAdapter implements PaymentGatewayAdapter {
  readonly providerName = "SANDBOX" as const;

  private getWebhookSecret(): string {
    return (
      process.env.PAYMENT_WEBHOOK_SECRET ||
      "dev_only_sandbox_webhook_secret_meridian_stays"
    );
  }

  async createOrder(input: PaymentOrderCreateInput): Promise<PaymentOrderResult> {
    const orderId = `order_sbx_${crypto.randomBytes(8).toString("hex")}`;
    return {
      provider: "SANDBOX",
      providerOrderId: orderId,
      checkoutOptions: {
        mode: "sandbox",
        orderId,
        amountMinor: input.amountMinor,
        currencyCode: input.currencyCode,
        notice:
          "Sandbox payment gateway active for development verification. Live Razorpay processing activates when RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET are configured.",
      },
    };
  }

  verifyClientCallback(input: PaymentVerificationInput): boolean {
    if (!input.providerOrderId || !input.providerPaymentId || !input.signature) {
      return false;
    }
    const payload = `${input.providerOrderId}|${input.providerPaymentId}`;
    return verifyHmacSha256(payload, input.signature, this.getWebhookSecret());
  }

  verifyWebhookSignature(rawBody: string, signatureHeader: string): boolean {
    if (!signatureHeader) return false;
    return verifyHmacSha256(rawBody, signatureHeader, this.getWebhookSecret());
  }

  signSandboxCallback(providerOrderId: string, providerPaymentId: string): string {
    return signHmacSha256(
      `${providerOrderId}|${providerPaymentId}`,
      this.getWebhookSecret()
    );
  }

  async initiateRefund(input: {
    providerPaymentId: string;
    amountMinor: number;
    reason: string;
  }): Promise<RefundResult> {
    return {
      providerRefundId: `rfnd_sbx_${crypto.randomBytes(8).toString("hex")}`,
      // Sandbox tracks refund lifecycle accurately; never claim instant bank credit
      status: "INITIATED",
      instant: false,
    };
  }
}

class RazorpayPaymentAdapter implements PaymentGatewayAdapter {
  readonly providerName = "RAZORPAY" as const;

  private getCredentials() {
    const keyId = process.env.RAZORPAY_KEY_ID;
    const keySecret = process.env.RAZORPAY_KEY_SECRET;
    const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
    if (!keyId || !keySecret) {
      throw new AppError(
        "Razorpay gateway selected without RAZORPAY_KEY_ID/RAZORPAY_KEY_SECRET configured.",
        500,
        "PAYMENT_CONFIG_ERROR"
      );
    }
    return { keyId, keySecret, webhookSecret: webhookSecret || keySecret };
  }

  async createOrder(input: PaymentOrderCreateInput): Promise<PaymentOrderResult> {
    const { keyId, keySecret } = this.getCredentials();
    const auth = Buffer.from(`${keyId}:${keySecret}`).toString("base64");
    const response = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: {
        Authorization: `Basic ${auth}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        amount: input.amountMinor,
        currency: input.currencyCode,
        receipt: input.bookingReference,
        notes: {
          reservationId: input.reservationId,
          method: input.method,
        },
      }),
    });

    if (!response.ok) {
      throw new AppError(
        "Payment gateway rejected order initialization.",
        502,
        "RAZORPAY_ORDER_FAILED"
      );
    }
    const order = (await response.json()) as { id: string };
    return {
      provider: "RAZORPAY",
      providerOrderId: order.id,
      checkoutOptions: {
        mode: "razorpay",
        keyId,
        orderId: order.id,
        amountMinor: input.amountMinor,
        currencyCode: input.currencyCode,
        notice: "Secured via Razorpay payment gateway.",
      },
    };
  }

  verifyClientCallback(input: PaymentVerificationInput): boolean {
    const { keySecret } = this.getCredentials();
    const payload = `${input.providerOrderId}|${input.providerPaymentId}`;
    return verifyHmacSha256(payload, input.signature, keySecret);
  }

  verifyWebhookSignature(rawBody: string, signatureHeader: string): boolean {
    const { webhookSecret } = this.getCredentials();
    if (!signatureHeader) return false;
    return verifyHmacSha256(rawBody, signatureHeader, webhookSecret);
  }

  async initiateRefund(input: {
    providerPaymentId: string;
    amountMinor: number;
    reason: string;
  }): Promise<RefundResult> {
    const { keyId, keySecret } = this.getCredentials();
    const auth = Buffer.from(`${keyId}:${keySecret}`).toString("base64");
    const response = await fetch(
      `https://api.razorpay.com/v1/payments/${encodeURIComponent(input.providerPaymentId)}/refund`,
      {
        method: "POST",
        headers: {
          Authorization: `Basic ${auth}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          amount: input.amountMinor,
          notes: { reason: input.reason },
        }),
      }
    );

    if (!response.ok) {
      throw new AppError("Razorpay refund request failed", 502, "RAZORPAY_REFUND_FAILED");
    }
    const data = (await response.json()) as { id: string; status?: string };
    return {
      providerRefundId: data.id,
      status: data.status === "processed" ? "PROCESSED" : "INITIATED",
      instant: false,
    };
  }
}

export const sandboxPaymentAdapter = new SandboxPaymentAdapter();
const razorpayPaymentAdapter = new RazorpayPaymentAdapter();

export function getActivePaymentAdapter(): PaymentGatewayAdapter {
  const configured = (process.env.PAYMENT_PROVIDER || "sandbox").toLowerCase();
  if (
    configured === "razorpay" &&
    process.env.RAZORPAY_KEY_ID &&
    process.env.RAZORPAY_KEY_SECRET
  ) {
    return razorpayPaymentAdapter;
  }
  return sandboxPaymentAdapter;
}
