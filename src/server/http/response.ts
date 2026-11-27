import { NextRequest, NextResponse } from "next/server";
import { ZodSchema } from "zod";
import { AppError, errorResponsePayload } from "@/server/security/errors";
import {
  checkRateLimit,
  getClientIp,
  verifySameOriginRequest,
} from "@/server/security/rate-limit";

export function jsonOk(data: unknown, status = 200): NextResponse {
  return NextResponse.json(data, { status });
}

export function jsonError(err: unknown): NextResponse {
  const { status, body } = errorResponsePayload(err);
  return NextResponse.json(body, { status });
}

export async function parseJsonBody<T>(
  req: NextRequest,
  schema: ZodSchema<T>
): Promise<T> {
  if (!verifySameOriginRequest(req)) {
    throw new AppError("Cross-origin state mutation blocked.", 403, "CSRF_ORIGIN_MISMATCH");
  }
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw new AppError("Invalid JSON request body.", 400, "INVALID_JSON");
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw new AppError(
      parsed.error.issues[0]?.message || "Validation failed.",
      400,
      "VALIDATION_ERROR",
      parsed.error.flatten()
    );
  }
  return parsed.data;
}

export function enforceRateLimit(
  req: NextRequest,
  scope: string,
  limit = 60,
  windowMs = 60_000
): void {
  const ip = getClientIp(req);
  const res = checkRateLimit(`${scope}:${ip}`, limit, windowMs);
  if (!res.allowed) {
    throw new AppError(
      "Too many requests. Please wait a moment and try again.",
      429,
      "RATE_LIMITED"
    );
  }
}
