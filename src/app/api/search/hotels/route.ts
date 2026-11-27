import { NextRequest } from "next/server";
import { hotelSearchSchema } from "@/lib/validation/schemas";
import { searchAvailableProperties } from "@/server/services/search.service";
import { getCurrentSession } from "@/server/auth/session";
import { db, searchHistory } from "@/server/db";
import { enforceRateLimit, jsonError, jsonOk } from "@/server/http/response";
import { AppError } from "@/server/security/errors";

export async function GET(req: NextRequest) {
  try {
    enforceRateLimit(req, "search:hotels", 120, 60_000);
    const sp = req.nextUrl.searchParams;
    const raw = {
      q: sp.get("q") ?? "",
      checkIn: sp.get("checkIn") || undefined,
      checkOut: sp.get("checkOut") || undefined,
      rooms: sp.get("rooms") ?? 1,
      adults: sp.get("adults") ?? 2,
      children: sp.get("children") ?? 0,
      childAges: sp.getAll("childAge").map(Number).filter(Number.isFinite),
      minPrice: sp.get("minPrice") ? Number(sp.get("minPrice")) : undefined,
      maxPrice: sp.get("maxPrice") ? Number(sp.get("maxPrice")) : undefined,
      stars: sp.getAll("star").map(Number).filter(Number.isFinite),
      propertyTypes: sp.getAll("type").filter(Boolean),
      minRating: sp.get("minRating") ? Number(sp.get("minRating")) : undefined,
      amenities: sp.getAll("amenity").filter(Boolean),
      freeCancellation: sp.get("freeCancellation") === "true",
      payAtProperty: sp.get("payAtProperty") === "true",
      instantConfirmation: sp.get("instantConfirmation") === "true",
      sort: sp.get("sort") ?? "recommended",
      page: sp.get("page") ?? 1,
      pageSize: sp.get("pageSize") ?? 12,
    };

    const parsed = hotelSearchSchema.safeParse(raw);
    if (!parsed.success) {
      throw new AppError(
        parsed.error.issues[0]?.message || "Invalid search parameters",
        400,
        "INVALID_SEARCH_PARAMS"
      );
    }

    const results = await searchAvailableProperties(parsed.data);

    // Record privacy-respecting search history for signed-in customer if query present
    const session = await getCurrentSession();
    if (session && parsed.data.q) {
      await db.insert(searchHistory).values({
        userId: session.userId,
        queryText: parsed.data.q,
        checkIn: results.checkIn,
        checkOut: results.checkOut,
        guestsSummary: `${parsed.data.rooms} room, ${parsed.data.adults} adults${parsed.data.children ? `, ${parsed.data.children} children` : ""}`,
      });
    }

    return jsonOk(results);
  } catch (err) {
    return jsonError(err);
  }
}
