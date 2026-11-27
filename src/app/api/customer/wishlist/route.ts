import { NextRequest } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db, wishlists } from "@/server/db";
import { requireSession } from "@/server/auth/session";
import { jsonError, jsonOk, parseJsonBody } from "@/server/http/response";

const schema = z.object({
  propertyId: z.string().uuid(),
});

export async function POST(req: NextRequest) {
  try {
    const session = await requireSession();
    const body = await parseJsonBody(req, schema);

    const existing = await db
      .select()
      .from(wishlists)
      .where(
        and(
          eq(wishlists.userId, session.userId),
          eq(wishlists.propertyId, body.propertyId)
        )
      )
      .limit(1);

    if (existing.length > 0) {
      await db
        .delete(wishlists)
        .where(
          and(
            eq(wishlists.userId, session.userId),
            eq(wishlists.propertyId, body.propertyId)
          )
        );
      return jsonOk({ saved: false });
    }

    await db.insert(wishlists).values({
      userId: session.userId,
      propertyId: body.propertyId,
    });
    return jsonOk({ saved: true });
  } catch (err) {
    return jsonError(err);
  }
}
