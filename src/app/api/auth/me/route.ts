import { NextRequest } from "next/server";
import { getCurrentSession } from "@/server/auth/session";
import { otpRequestSchema, otpVerifySchema } from "@/lib/validation/schemas";
import { createOtpChallenge, verifyOtpChallenge } from "@/server/services/auth.service";
import { createUserSession, getSessionFromToken, setSessionCookie } from "@/server/auth/session";
import { enforceRateLimit, jsonError, jsonOk, parseJsonBody } from "@/server/http/response";
import { getClientIp } from "@/server/security/rate-limit";

export async function GET() {
  try {
    const session = await getCurrentSession();
    return jsonOk({ session });
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    enforceRateLimit(req, "auth:otp", 10, 60_000);
    const raw = (await req.clone().json()) as { action?: string };
    if (raw.action === "verify") {
      const parsed = await parseJsonBody(req, otpVerifySchema);
      const user = await verifyOtpChallenge(parsed);
      const created = await createUserSession(user.id, {
        ipAddress: getClientIp(req),
        userAgent: req.headers.get("user-agent"),
      });
      await setSessionCookie(created.rawToken, created.expiresAt);
      const session = await getSessionFromToken(created.rawToken);
      return jsonOk({ verified: true, session });
    }

    const parsed = await parseJsonBody(req, otpRequestSchema);
    const challenge = await createOtpChallenge(parsed);
    return jsonOk(challenge);
  } catch (err) {
    return jsonError(err);
  }
}
