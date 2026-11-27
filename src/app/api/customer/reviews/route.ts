import { NextRequest } from "next/server";
import { reviewCreateSchema } from "@/lib/validation/schemas";
import { requireSession } from "@/server/auth/session";
import { publishVerifiedStayReview } from "@/server/services/customer.service";
import { jsonError, jsonOk, parseJsonBody } from "@/server/http/response";

export async function POST(req: NextRequest) {
  try {
    const session = await requireSession();
    const body = await parseJsonBody(req, reviewCreateSchema);
    const review = await publishVerifiedStayReview({
      userId: session.userId,
      ...body,
    });
    return jsonOk({ review }, 201);
  } catch (err) {
    return jsonError(err);
  }
}
