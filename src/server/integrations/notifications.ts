import { eq } from "drizzle-orm";
import { db, notifications, notificationPreferences, users } from "@/server/db";
import { generateOpaqueToken } from "@/server/security/crypto";

export interface DispatchNotificationInput {
  userId: string;
  channel: "EMAIL" | "SMS" | "WHATSAPP" | "IN_APP";
  eventType: string;
  subject: string;
  bodyText: string;
  isTransactional?: boolean;
  metadata?: Record<string, unknown>;
}

export async function dispatchNotification(
  input: DispatchNotificationInput
): Promise<{ id: string; status: string }> {
  const [userRow] = await db
    .select({ email: users.email, phone: users.phone })
    .from(users)
    .where(eq(users.id, input.userId))
    .limit(1);

  if (!userRow) {
    return { id: "", status: "SKIPPED" };
  }

  const [prefs] = await db
    .select()
    .from(notificationPreferences)
    .where(eq(notificationPreferences.userId, input.userId))
    .limit(1);

  const isTransactional = input.isTransactional ?? true;

  if (!isTransactional && prefs) {
    if (input.channel === "EMAIL" && !prefs.promotionalEmail) {
      return { id: "", status: "OPTED_OUT" };
    }
    if (input.channel === "SMS" && !prefs.promotionalSms) {
      return { id: "", status: "OPTED_OUT" };
    }
  }

  if (input.channel === "WHATSAPP" && (!prefs || !prefs.whatsappTransactional)) {
    return { id: "", status: "OPTED_OUT" };
  }

  const recipient =
    input.channel === "EMAIL"
      ? userRow.email || "unavailable"
      : input.channel === "SMS" || input.channel === "WHATSAPP"
      ? userRow.phone || userRow.email || "unavailable"
      : userRow.email || input.userId;

  let status = "DELIVERED_SANDBOX";
  let providerMessageId = `outbox_${generateOpaqueToken(6)}`;

  if (
    input.channel === "EMAIL" &&
    process.env.EMAIL_PROVIDER === "resend" &&
    process.env.RESEND_API_KEY &&
    userRow.email
  ) {
    try {
      const resp = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: process.env.EMAIL_FROM || "Meridian Stays <no-reply@meridianstays.in>",
          to: [userRow.email],
          subject: input.subject,
          text: input.bodyText,
        }),
      });
      if (resp.ok) {
        const json = (await resp.json()) as { id: string };
        status = "SENT";
        providerMessageId = json.id;
      } else {
        status = "FAILED";
      }
    } catch {
      status = "FAILED";
    }
  }

  const [inserted] = await db
    .insert(notifications)
    .values({
      userId: input.userId,
      channel: input.channel,
      eventType: input.eventType,
      recipientAddress: recipient,
      subject: input.subject,
      bodyText: input.bodyText,
      metadataJson: input.metadata ?? {},
      status,
      providerMessageId,
    })
    .returning({ id: notifications.id, status: notifications.status });

  return inserted;
}
