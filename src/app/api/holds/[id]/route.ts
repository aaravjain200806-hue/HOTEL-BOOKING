import { NextRequest } from "next/server";
import { releaseHoldById } from "@/server/services/availability.service";
import { jsonError, jsonOk } from "@/server/http/response";
import { verifySameOriginRequest } from "@/server/security/rate-limit";
import { AppError } from "@/server/security/errors";

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    if (!verifySameOriginRequest(req)) {
      throw new AppError("Origin mismatch", 403, "CSRF_ORIGIN_MISMATCH");
    }
    const { id } = await context.params;
    await releaseHoldById(id);
    return jsonOk({ released: true });
  } catch (err) {
    return jsonError(err);
  }
}
