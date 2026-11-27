import { NextRequest } from "next/server";
import { getPropertyDetailBySlug } from "@/server/services/search.service";
import { getCurrentSession, GUEST_COOKIE_NAME } from "@/server/auth/session";
import { recordPropertyView } from "@/server/services/customer.service";
import { jsonError, jsonOk } from "@/server/http/response";
import { AppError } from "@/server/security/errors";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    const sp = req.nextUrl.searchParams;
    const detail = await getPropertyDetailBySlug(slug, {
      checkIn: sp.get("checkIn") || undefined,
      checkOut: sp.get("checkOut") || undefined,
      rooms: sp.get("rooms") ? Number(sp.get("rooms")) : 1,
      adults: sp.get("adults") ? Number(sp.get("adults")) : 2,
      children: sp.get("children") ? Number(sp.get("children")) : 0,
    });

    if (!detail) {
      throw new AppError("Property not found.", 404, "PROPERTY_NOT_FOUND");
    }

    const session = await getCurrentSession();
    const guestSid = req.cookies.get(GUEST_COOKIE_NAME)?.value ?? null;
    await recordPropertyView({
      propertyId: detail.property.id,
      userId: session?.userId ?? null,
      sessionKey: guestSid,
    });

    return jsonOk(detail);
  } catch (err) {
    return jsonError(err);
  }
}
