import { NextRequest } from "next/server";
import { loginSchema } from "@/lib/validation/schemas";
import { authenticateWithPassword } from "@/server/services/auth.service";
import {
  createUserSession,
  getSessionFromToken,
  setSessionCookie,
} from "@/server/auth/session";
import { enforceRateLimit, jsonError, jsonOk, parseJsonBody } from "@/server/http/response";
import { getClientIp } from "@/server/security/rate-limit";

export async function POST(req: NextRequest) {
  try {
    enforceRateLimit(req, "auth:login", 20, 60_000);
    const body = await parseJsonBody(req, loginSchema);
    const ipAddress = getClientIp(req);
    const userAgent = req.headers.get("user-agent");

    const user = await authenticateWithPassword(body);
    const created = await createUserSession(user.id, { ipAddress, userAgent });
    await setSessionCookie(created.rawToken, created.expiresAt);
    const session = await getSessionFromToken(created.rawToken);

    return jsonOk({ session });
  } catch (err) {
    return jsonError(err);
  }
}
