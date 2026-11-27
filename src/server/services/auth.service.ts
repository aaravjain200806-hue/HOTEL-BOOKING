import { and, eq, gt, isNull, or } from "drizzle-orm";
import {
  db,
  consentRecords,
  customers,
  notificationPreferences,
  otpChallenges,
  roles,
  userProfiles,
  userRoles,
  users,
} from "@/server/db";
import {
  generateNumericOtp,
  hashPassword,
  sha256Hex,
  verifyPassword,
} from "@/server/security/crypto";
import { AppError } from "@/server/security/errors";
import { recordAuditLog } from "@/server/security/audit";
import { dispatchNotification } from "@/server/integrations/notifications";

export async function registerCustomerAccount(input: {
  fullName: string;
  email: string;
  phone?: string;
  password: string;
  marketingConsent?: boolean;
  ipAddress?: string | null;
  userAgent?: string | null;
}) {
  const emailNorm = input.email.trim().toLowerCase();
  const phoneNorm = input.phone?.trim() || null;

  const existing = await db
    .select({ id: users.id })
    .from(users)
    .where(
      phoneNorm
        ? or(eq(users.email, emailNorm), eq(users.phone, phoneNorm))
        : eq(users.email, emailNorm)
    )
    .limit(1);

  if (existing.length > 0) {
    throw new AppError(
      "An account with this email or mobile number already exists.",
      409,
      "ACCOUNT_EXISTS"
    );
  }

  const passwordHash = await hashPassword(input.password);

  const [customerRole] = await db
    .select()
    .from(roles)
    .where(eq(roles.code, "CUSTOMER"))
    .limit(1);

  if (!customerRole) {
    throw new AppError(
      "System roles are not initialized. Run database seed first.",
      500,
      "ROLES_NOT_SEEDED"
    );
  }

  const createdUser = await db.transaction(async (tx) => {
    const [user] = await tx
      .insert(users)
      .values({
        email: emailNorm,
        phone: phoneNorm,
        passwordHash,
        status: "ACTIVE",
      })
      .returning();

    await tx.insert(userProfiles).values({
      userId: user.id,
      fullName: input.fullName.trim(),
      preferredCurrency: "INR",
      preferredLocale: "en-IN",
      countryCode: "IN",
    });

    await tx.insert(userRoles).values({
      userId: user.id,
      roleId: customerRole.id,
    });

    await tx.insert(customers).values({
      userId: user.id,
      fullName: input.fullName.trim(),
      email: emailNorm,
      phone: phoneNorm,
    });

    await tx.insert(notificationPreferences).values({
      userId: user.id,
      bookingEmail: true,
      bookingSms: Boolean(phoneNorm),
      promotionalEmail: Boolean(input.marketingConsent),
      promotionalSms: false,
      whatsappTransactional: false,
    });

    await tx.insert(consentRecords).values([
      {
        userId: user.id,
        purpose: "PRIVACY_TERMS",
        granted: true,
        policyVersion: "2026.1",
        ipAddress: input.ipAddress ?? null,
        userAgent: input.userAgent ?? null,
      },
      {
        userId: user.id,
        purpose: "MARKETING_EMAIL",
        granted: Boolean(input.marketingConsent),
        policyVersion: "2026.1",
        ipAddress: input.ipAddress ?? null,
        userAgent: input.userAgent ?? null,
      },
    ]);

    await recordAuditLog(
      {
        actorUserId: user.id,
        actorRole: "CUSTOMER",
        entityType: "USER",
        entityId: user.id,
        action: "ACCOUNT_REGISTERED",
        newState: { email: emailNorm, hasPhone: Boolean(phoneNorm) },
        ipAddress: input.ipAddress,
      },
      tx
    );

    return user;
  });

  await dispatchNotification({
    userId: createdUser.id,
    channel: "EMAIL",
    eventType: "WELCOME_VERIFICATION",
    subject: "Welcome to Meridian Stays — Your account is active",
    bodyText: `Hello ${input.fullName}, welcome to Meridian Stays. You can manage your bookings, saved stays, and privacy preferences anytime from My Profile.`,
    isTransactional: true,
  });

  return createdUser;
}

export async function authenticateWithPassword(input: {
  identifier: string;
  password: string;
}) {
  const idNorm = input.identifier.trim().toLowerCase();
  const [user] = await db
    .select()
    .from(users)
    .where(
      and(
        or(eq(users.email, idNorm), eq(users.phone, input.identifier.trim())),
        isNull(users.deletedAt)
      )
    )
    .limit(1);

  if (!user || !user.passwordHash) {
    throw new AppError("Invalid credentials.", 401, "INVALID_CREDENTIALS");
  }

  if (user.status !== "ACTIVE") {
    throw new AppError(
      "This account is currently suspended or deactivated.",
      403,
      "ACCOUNT_INACTIVE"
    );
  }

  const valid = await verifyPassword(input.password, user.passwordHash);
  if (!valid) {
    throw new AppError("Invalid credentials.", 401, "INVALID_CREDENTIALS");
  }

  await db
    .update(users)
    .set({ lastLoginAt: new Date(), updatedAt: new Date() })
    .where(eq(users.id, user.id));

  return user;
}

export async function createOtpChallenge(input: {
  channel: "EMAIL" | "MOBILE";
  target: string;
  purpose: "LOGIN" | "VERIFY_CONTACT" | "PASSWORD_RESET";
}): Promise<{ challengeId: string; expiresAt: Date; sandboxCode?: string }> {
  const targetNorm =
    input.channel === "EMAIL" ? input.target.trim().toLowerCase() : input.target.trim();
  const code = generateNumericOtp(6);
  const codeHash = sha256Hex(code);
  const expiresAt = new Date(Date.now() + 10 * 60_000);

  const [challenge] = await db
    .insert(otpChallenges)
    .values({
      channel: input.channel,
      target: targetNorm,
      purpose: input.purpose,
      codeHash,
      expiresAt,
    })
    .returning();

  const [user] = await db
    .select({ id: users.id })
    .from(users)
    .where(
      input.channel === "EMAIL"
        ? eq(users.email, targetNorm)
        : eq(users.phone, targetNorm)
    )
    .limit(1);

  if (user) {
    await dispatchNotification({
      userId: user.id,
      channel: input.channel === "EMAIL" ? "EMAIL" : "SMS",
      eventType: `OTP_${input.purpose}`,
      subject: "Your Meridian Stays verification code",
      bodyText: `Your 6-digit verification code is ${code}. It expires in 10 minutes.`,
      isTransactional: true,
    });
  }

  // Only reveal sandbox preview OTP when email/SMS providers are operating in database_outbox dev mode
  const isOutboxMode =
    (input.channel === "EMAIL" && (process.env.EMAIL_PROVIDER || "database_outbox") === "database_outbox") ||
    (input.channel === "MOBILE" && (process.env.SMS_PROVIDER || "database_outbox") === "database_outbox");

  return {
    challengeId: challenge.id,
    expiresAt,
    ...(isOutboxMode && process.env.NODE_ENV !== "production" ? { sandboxCode: code } : {}),
  };
}

export async function verifyOtpChallenge(input: {
  challengeId: string;
  code: string;
  newPassword?: string;
}) {
  const [challenge] = await db
    .select()
    .from(otpChallenges)
    .where(
      and(
        eq(otpChallenges.id, input.challengeId),
        isNull(otpChallenges.consumedAt),
        gt(otpChallenges.expiresAt, new Date())
      )
    )
    .limit(1);

  if (!challenge) {
    throw new AppError("Verification challenge expired or invalid.", 400, "OTP_INVALID");
  }

  if (challenge.attempts >= challenge.maxAttempts) {
    throw new AppError("Maximum verification attempts exceeded.", 429, "OTP_LOCKED");
  }

  const submittedHash = sha256Hex(input.code.trim());
  if (submittedHash !== challenge.codeHash) {
    await db
      .update(otpChallenges)
      .set({ attempts: challenge.attempts + 1 })
      .where(eq(otpChallenges.id, challenge.id));
    throw new AppError("Incorrect verification code.", 400, "OTP_MISMATCH");
  }

  await db
    .update(otpChallenges)
    .set({ consumedAt: new Date() })
    .where(eq(otpChallenges.id, challenge.id));

  const [user] = await db
    .select()
    .from(users)
    .where(
      and(
        challenge.channel === "EMAIL"
          ? eq(users.email, challenge.target)
          : eq(users.phone, challenge.target),
        isNull(users.deletedAt)
      )
    )
    .limit(1);

  if (!user) {
    throw new AppError("No active account matches this verified contact.", 404, "USER_NOT_FOUND");
  }

  const updates: Partial<typeof users.$inferInsert> = { updatedAt: new Date() };
  if (challenge.channel === "EMAIL") updates.emailVerifiedAt = new Date();
  if (challenge.channel === "MOBILE") updates.phoneVerifiedAt = new Date();

  if (challenge.purpose === "PASSWORD_RESET") {
    if (!input.newPassword || input.newPassword.length < 8) {
      throw new AppError(
        "New password of at least 8 characters is required.",
        400,
        "NEW_PASSWORD_REQUIRED"
      );
    }
    updates.passwordHash = await hashPassword(input.newPassword);
  }

  await db.update(users).set(updates).where(eq(users.id, user.id));
  return user;
}
