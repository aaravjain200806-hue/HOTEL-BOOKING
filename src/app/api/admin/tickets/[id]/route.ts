import { NextRequest } from "next/server";
import { z } from "zod";
import { jsonOk, jsonError, parseJsonBody, enforceRateLimit } from "@/server/http/response";
import { requireRoles } from "@/server/auth/session";
import { updateTicketAdmin } from "@/server/services/admin.service";

const ticketUpdateSchema = z.object({
  status: z.enum(["OPEN", "IN_PROGRESS", "WAITING_CUSTOMER", "RESOLVED", "CLOSED"]),
  priority: z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]).optional(),
  resolutionSummary: z.string().max(2000).optional(),
  replyMessage: z.string().max(5000).optional(),
});

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    enforceRateLimit(req, "admin:ticket-update", 60, 60_000);
    const session = await requireRoles(["SUPER_ADMIN", "SUPPORT_AGENT"]);
    const { id } = await params;
    const body = await parseJsonBody(req, ticketUpdateSchema);
    const updated = await updateTicketAdmin({
      ticketId: id,
      adminUserId: session.userId,
      status: body.status,
      priority: body.priority,
      resolutionSummary: body.resolutionSummary,
      replyMessage: body.replyMessage,
    });
    return jsonOk(updated);
  } catch (err) {
    return jsonError(err);
  }
}
