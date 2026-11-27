import { NextRequest } from "next/server";
import { jsonOk, jsonError, enforceRateLimit } from "@/server/http/response";
import { requireRoles } from "@/server/auth/session";
import { getAdminPlatformDashboard } from "@/server/services/admin.service";

export async function GET(req: NextRequest) {
  try {
    enforceRateLimit(req, "admin:dashboard", 60, 60_000);
    await requireRoles(["SUPER_ADMIN", "SUPPORT_AGENT"]);
    const data = await getAdminPlatformDashboard();
    return jsonOk(data);
  } catch (err) {
    return jsonError(err);
  }
}
