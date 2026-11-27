import { NextRequest } from "next/server";
import { getLocationSuggestions } from "@/server/services/search.service";
import { enforceRateLimit, jsonError, jsonOk } from "@/server/http/response";

export async function GET(req: NextRequest) {
  try {
    enforceRateLimit(req, "search:suggestions", 120, 60_000);
    const q = req.nextUrl.searchParams.get("q") || "";
    const suggestions = await getLocationSuggestions(q);
    return jsonOk(suggestions);
  } catch (err) {
    return jsonError(err);
  }
}
