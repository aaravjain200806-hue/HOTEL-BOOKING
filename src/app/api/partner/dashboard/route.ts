import { NextRequest } from "next/server";
import { requireRoles } from "@/server/auth/session";
import { getPartnerDashboardOverview } from "@/server/services/partner.service";
import { jsonError, jsonOk } from "@/server/http/response";
import { AppError } from "@/server/security/errors";
import { db, destinations } from "@/server/db";
import { asc } from "drizzle-orm";

export async function GET(req: NextRequest) {
  try {
    const session = await requireRoles(["PARTNER_OWNER", "PARTNER_MANAGER", "SUPER_ADMIN"]);
    const requestedPartnerId = req.nextUrl.searchParams.get("partnerId");
    const partnerId =
      requestedPartnerId && (session.roles.includes("SUPER_ADMIN") || session.partnerIds.includes(requestedPartnerId))
        ? requestedPartnerId
        : session.partnerIds[0];

    if (!partnerId) {
      throw new AppError("No partner organization linked to your account.", 404, "PARTNER_NOT_LINKED");
    }

    const status = req.nextUrl.searchParams.get("status") || undefined;
    const q = req.nextUrl.searchParams.get("q") || undefined;

    const [overview, destList] = await Promise.all([
      getPartnerDashboardOverview(partnerId, { status, q }),
      db.select().from(destinations).orderBy(asc(destinations.name)),
    ]);

    return jsonOk({ ...overview, destinations: destList });
  } catch (err) {
    return jsonError(err);
  }
}
