import { NextRequest } from "next/server";
import { z } from "zod";
import { db, reviewReports } from "@/server/db";
import { requireSession } from "@/server/auth/session";
import { jsonError, jsonOk, parseJsonBody } from "@/server/http/response";

const schema = z.object({
  reason: z.string().trim().min(5).max(400),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireSession();
    const { id } = await context.params;
    const body = await parseJsonBody(req, schema);
    const [report] = await db
      .insert(reviewReports)
      .values({
        reviewId: id,
        reportedByUserId: session.userId,
        reason: body.reason,
        status: "OPEN",
      })
      .returning();
    return jsonOk({ report }, 201);
  } catch (err) {
    return jsonError(err);
  }
}
