import { NextRequest } from "next/server";

interface RateBucket {
  count: number;
  resetAt: number;
}

declare global {
  var __meridianRateBuckets: Map<string, RateBucket> | undefined;
}

const buckets =
  globalThis.__meridianRateBuckets ?? new Map<string, RateBucket>();

if (!globalThis.__meridianRateBuckets) {
  globalThis.__meridianRateBuckets = buckets;
}

export function getClientIp(req: NextRequest): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0]?.trim() || "127.0.0.1";
  }
  return req.headers.get("x-real-ip") || "127.0.0.1";
}

export function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number
): { allowed: boolean; remaining: number; resetAt: number } {
  const now = Date.now();
  const current = buckets.get(key);

  if (!current || current.resetAt <= now) {
    const next: RateBucket = { count: 1, resetAt: now + windowMs };
    buckets.set(key, next);
    return { allowed: true, remaining: limit - 1, resetAt: next.resetAt };
  }

  if (current.count >= limit) {
    return { allowed: false, remaining: 0, resetAt: current.resetAt };
  }

  current.count += 1;
  return {
    allowed: true,
    remaining: Math.max(0, limit - current.count),
    resetAt: current.resetAt,
  };
}

export function verifySameOriginRequest(req: NextRequest): boolean {
  const method = req.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") {
    return true;
  }
  // Webhook endpoints use cryptographic provider signatures instead of Origin headers
  if (req.nextUrl.pathname.startsWith("/api/payments/webhook")) {
    return true;
  }

  const origin = req.headers.get("origin");
  const host = req.headers.get("host");
  if (!origin || !host) {
    // Non-browser API clients (curl/test runners without Origin) pass if not cross-origin browser submission
    return true;
  }
  try {
    const originHost = new URL(origin).host;
    return originHost === host;
  } catch {
    return false;
  }
}
