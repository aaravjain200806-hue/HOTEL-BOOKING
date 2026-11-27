import { cookies } from "next/headers";
import { and, eq, gt, isNull } from "drizzle-orm";
import {
  db,
  users,
  userProfiles,
  userRoles,
  roles,
  userSessions,
  partnerUsers,
  customers,
} from "@/server/db";
import { generateOpaqueToken, sha256Hex } from "@/server/security/crypto";
import { AppError } from "@/server/security/errors";

export const SESSION_COOKIE_NAME = "meridian_session";
export const GUEST_COOKIE_NAME = "meridian_guest_sid";
const SESSION_TTL_DAYS = 14;

export type PlatformRoleCode =
  | "CUSTOMER"
  | "PARTNER_OWNER"
  | "PARTNER_MANAGER"
  | "SUPER_ADMIN"
  | "SUPPORT_AGENT";

export interface AuthenticatedSession {
  sessionId: string;
  userId: string;
  email: string | null;
  phone: string | null;
  fullName: string;
  preferredCurrency: string;
  roles: PlatformRoleCode[];
  customerId: string | null;
  partnerIds: string[];
  emailVerified: boolean;
  phoneVerified: boolean;
}

export async function createUserSession(
  userId: string,
  meta?: { ipAddress?: string | null; userAgent?: string | null }
): Promise<{ rawToken: string; expiresAt: Date }> {
  const rawToken = generateOpaqueToken(32);
  const tokenHash = sha256Hex(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 86_400_000);

  await db.insert(userSessions).values({
    userId,
    tokenHash,
    ipAddress: meta?.ipAddress ?? null,
    userAgent: meta?.userAgent ?? null,
    expiresAt,
  });

  return { rawToken, expiresAt };
}

export async function setSessionCookie(rawToken: string, expiresAt: Date): Promise<void> {
  const store = await cookies();
  store.set(SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const store = await cookies();
  store.delete(SESSION_COOKIE_NAME);
}

export async function revokeCurrentSession(): Promise<void> {
  const store = await cookies();
  const raw = store.get(SESSION_COOKIE_NAME)?.value;
  if (raw) {
    await db
      .update(userSessions)
      .set({ revokedAt: new Date() })
      .where(eq(userSessions.tokenHash, sha256Hex(raw)));
  }
  store.delete(SESSION_COOKIE_NAME);
}

export async function getSessionFromToken(
  rawToken: string | undefined | null
): Promise<AuthenticatedSession | null> {
  if (!rawToken) return null;
  const tokenHash = sha256Hex(rawToken);
  const now = new Date();

  const sessionRows = await db
    .select({
      sessionId: userSessions.id,
      userId: users.id,
      email: users.email,
      phone: users.phone,
      status: users.status,
      emailVerifiedAt: users.emailVerifiedAt,
      phoneVerifiedAt: users.phoneVerifiedAt,
      fullName: userProfiles.fullName,
      preferredCurrency: userProfiles.preferredCurrency,
    })
    .from(userSessions)
    .innerJoin(users, eq(userSessions.userId, users.id))
    .leftJoin(userProfiles, eq(users.id, userProfiles.userId))
    .where(
      and(
        eq(userSessions.tokenHash, tokenHash),
        isNull(userSessions.revokedAt),
        gt(userSessions.expiresAt, now),
        isNull(users.deletedAt)
      )
    )
    .limit(1);

  const row = sessionRows[0];
  if (!row || row.status !== "ACTIVE") {
    return null;
  }

  const [roleRows, partnerRows, customerRows] = await Promise.all([
    db
      .select({ code: roles.code })
      .from(userRoles)
      .innerJoin(roles, eq(userRoles.roleId, roles.id))
      .where(eq(userRoles.userId, row.userId)),
    db
      .select({ partnerId: partnerUsers.partnerId })
      .from(partnerUsers)
      .where(and(eq(partnerUsers.userId, row.userId), eq(partnerUsers.isActive, true))),
    db
      .select({ id: customers.id })
      .from(customers)
      .where(and(eq(customers.userId, row.userId), isNull(customers.deletedAt)))
      .limit(1),
  ]);

  return {
    sessionId: row.sessionId,
    userId: row.userId,
    email: row.email,
    phone: row.phone,
    fullName: row.fullName ?? row.email ?? "Guest",
    preferredCurrency: row.preferredCurrency ?? "INR",
    roles: roleRows.map((r) => r.code as PlatformRoleCode),
    customerId: customerRows[0]?.id ?? null,
    partnerIds: partnerRows.map((p) => p.partnerId),
    emailVerified: Boolean(row.emailVerifiedAt),
    phoneVerified: Boolean(row.phoneVerifiedAt),
  };
}

export async function getCurrentSession(): Promise<AuthenticatedSession | null> {
  const store = await cookies();
  const raw = store.get(SESSION_COOKIE_NAME)?.value;
  return getSessionFromToken(raw);
}

export async function requireSession(): Promise<AuthenticatedSession> {
  const session = await getCurrentSession();
  if (!session) {
    throw new AppError("Authentication required. Please sign in.", 401, "UNAUTHORIZED");
  }
  return session;
}

export async function requireRoles(
  allowed: PlatformRoleCode[]
): Promise<AuthenticatedSession> {
  const session = await requireSession();
  const hasRole = session.roles.some((r) => allowed.includes(r));
  if (!hasRole) {
    throw new AppError(
      "You do not have permission to access this resource.",
      403,
      "FORBIDDEN"
    );
  }
  return session;
}

export async function requirePartnerMembership(
  partnerId: string
): Promise<AuthenticatedSession> {
  const session = await requireSession();
  if (session.roles.includes("SUPER_ADMIN")) {
    return session;
  }
  if (!session.partnerIds.includes(partnerId)) {
    throw new AppError(
      "Partner access denied for this organization.",
      403,
      "PARTNER_FORBIDDEN"
    );
  }
  return session;
}
