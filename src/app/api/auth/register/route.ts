import { NextRequest } from "next/server";
import { registerSchema } from "@/lib/validation/schemas";
import { registerCustomerAccount } from "@/server/services/auth.service";
import { createUserSession, setSessionCookie } from "@/server/auth/session";
import { enforceRateLimit, jsonError, jsonOk, parseJsonBody } from "@/server/http/response";
import { getClientIp } from "@/server/security/rate-limit";

export async function POST(req: NextRequest) {
  try {
    enforceRateLimit(req, "auth:register", 15, 60_000);
    const body = await parseJsonBody(req, registerSchema);
    const ipAddress = getClientIp(req);
    const userAgent = req.headers.get("user-agent");

    const user = await registerCustomerAccount({
      fullName: body.fullName,
      email: body.email,
      phone: body.phone || undefined,
      password: body.password,
      marketingConsent: body.marketingConsent,
      ipAddress,
      userAgent,
    });

    const session = await createUserSession(user.id, { ipAddress, userAgent });
    await setSessionCookie(session.rawToken, session.expiresAt);

    return jsonOk({
      user: {
        id: user.id,
        email: user.email,
        phone: user.phone,
        fullName: body.fullName,
      },
    }, 201);
  } catch (err) {
    return jsonError(err);
  }
}
