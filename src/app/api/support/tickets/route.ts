import { NextRequest } from "next/server";
import { desc, eq } from "drizzle-orm";
import { db, supportTickets } from "@/server/db";
import { supportTicketSchema } from "@/lib/validation/schemas";
import { getCurrentSession, requireSession } from "@/server/auth/session";
import { createSupportTicketRecord } from "@/server/services/customer.service";
import { enforceRateLimit, jsonError, jsonOk, parseJsonBody } from "@/server/http/response";

export async function GET() {
  try {
    const session = await requireSession();
    const tickets = await db
      .select()
      .from(supportTickets)
      .where(eq(supportTickets.userId, session.userId))
      .orderBy(desc(supportTickets.createdAt));
    return jsonOk({ tickets });
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    enforceRateLimit(req, "support:create", 15, 60_000);
    const body = await parseJsonBody(req, supportTicketSchema);
    const session = await getCurrentSession();
    const ticket = await createSupportTicketRecord({
      userId: session?.userId ?? null,
      ...body,
    });
    return jsonOk({ ticket }, 201);
  } catch (err) {
    return jsonError(err);
  }
}
