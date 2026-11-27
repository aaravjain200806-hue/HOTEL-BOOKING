import { NextRequest } from "next/server";
import { otpRequestSchema, otpVerifySchema } from "@/lib/validation/schemas";
import { createOtpChallenge, verifyOtpChallenge } from "@/server/services/auth.service";
import { createUserSession, getSessionFromToken, setSessionCookie } from "@/server/auth/session";
import { enforceRateLimit, jsonError, jsonOk, parseJsonBody } from "@/server/http/response";
import { getClientIp } from "@/server/security/rate-limit";

export async function POST(req: NextRequest) {
  try {
    enforceRateLimit(req, "auth:otp:request", 10, 60_000);
    const body = await parseJsonBody(req, otpRequestSchema);
    const challenge = await createOtpChallenge(body);
    return jsonOk(challenge, 201);
  } catch (err) {
    return jsonError(err);
  }
}

export async function PUT(req: NextRequest) {
  try {
    enforceRateLimit(req, "auth:otp:verify", 15, 60_000);
    const body = await parseJsonBody(req, otpVerifySchema);
    const user = await verifyOtpChallenge(body);
    const created = await createUserSession(user.id, {
      ipAddress: getClientIp(req),
      userAgent: req.headers.get("user-agent"),
    });
    await setSessionCookie(created.rawToken, created.expiresAt);
    const session = await getSessionFromToken(created.rawToken);
    return jsonOk({ verified: true, session });
  } catch (err) {
    return jsonError(err);
  }
}
