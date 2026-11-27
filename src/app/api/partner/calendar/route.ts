import { NextRequest } from "next/server";
import { rateCalendarUpdateSchema } from "@/lib/validation/schemas";
import { requireRoles } from "@/server/auth/session";
import {
  applyRateAndInventoryUpdate,
  getPartnerCalendarMatrix,
} from "@/server/services/partner.service";
import { todayIsoUtc } from "@/lib/utils/dates";
import { jsonError, jsonOk, parseJsonBody } from "@/server/http/response";
import { AppError } from "@/server/security/errors";

export async function GET(req: NextRequest) {
  try {
    const session = await requireRoles(["PARTNER_OWNER", "PARTNER_MANAGER", "SUPER_ADMIN"]);
    const partnerId = session.partnerIds[0];
    const roomTypeId = req.nextUrl.searchParams.get("roomTypeId");
    const startDate = req.nextUrl.searchParams.get("startDate") || todayIsoUtc();
    const days = Number(req.nextUrl.searchParams.get("days") || 14);
    if (!partnerId || !roomTypeId) {
      throw new AppError("roomTypeId and active partner membership are required.", 400, "MISSING_PARAMS");
    }
    const matrix = await getPartnerCalendarMatrix(roomTypeId, partnerId, startDate, Math.min(31, days));
    return jsonOk(matrix);
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await requireRoles(["PARTNER_OWNER", "PARTNER_MANAGER", "SUPER_ADMIN"]);
    const partnerId = session.partnerIds[0];
    if (!partnerId) {
      throw new AppError("Partner membership required.", 403, "FORBIDDEN");
    }
    const body = await parseJsonBody(req, rateCalendarUpdateSchema);
    const outcome = await applyRateAndInventoryUpdate(partnerId, session.userId, body);
    return jsonOk(outcome);
  } catch (err) {
    return jsonError(err);
  }
}
