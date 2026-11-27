import { NextRequest } from "next/server";
import { revokeCurrentSession } from "@/server/auth/session";
import { jsonError, jsonOk } from "@/server/http/response";
import { verifySameOriginRequest } from "@/server/security/rate-limit";
import { AppError } from "@/server/security/errors";

export async function POST(req: NextRequest) {
  try {
    if (!verifySameOriginRequest(req)) {
      throw new AppError("Origin mismatch", 403, "CSRF_ORIGIN_MISMATCH");
    }
    await revokeCurrentSession();
    return jsonOk({ loggedOut: true });
  } catch (err) {
    return jsonError(err);
  }
}
