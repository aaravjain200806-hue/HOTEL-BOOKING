import { NextRequest } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db, partnerUsers, properties, reviewResponses, reviews } from "@/server/db";
import { requireRoles } from "@/server/auth/session";
import { jsonError, jsonOk, parseJsonBody } from "@/server/http/response";
import { AppError } from "@/server/security/errors";

const schema = z.object({
  responseText: z.string().trim().min(5).max(1200),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireRoles(["PARTNER_OWNER", "PARTNER_MANAGER"]);
    const { id } = await context.params;
    const body = await parseJsonBody(req, schema);

    const [rev] = await db
      .select({ review: reviews, partnerId: properties.partnerId })
      .from(reviews)
      .innerJoin(properties, eq(reviews.propertyId, properties.id))
      .where(eq(reviews.id, id))
      .limit(1);

    if (!rev || !session.partnerIds.includes(rev.partnerId)) {
      throw new AppError("Review not accessible.", 403, "FORBIDDEN");
    }

    const [pUser] = await db
      .select()
      .from(partnerUsers)
      .where(and(eq(partnerUsers.partnerId, rev.partnerId), eq(partnerUsers.userId, session.userId)))
      .limit(1);

    if (!pUser) throw new AppError("Partner profile not found.", 403, "FORBIDDEN");

    const [resp] = await db
      .insert(reviewResponses)
      .values({
        reviewId: id,
        partnerUserId: pUser.id,
        responseText: body.responseText,
      })
      .onConflictDoUpdate({
        target: reviewResponses.reviewId,
        set: { responseText: body.responseText },
      })
      .returning();

    return jsonOk({ response: resp });
  } catch (err) {
    return jsonError(err);
  }
}
