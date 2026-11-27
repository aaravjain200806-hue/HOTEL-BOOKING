import { NextRequest } from "next/server";
import { z } from "zod";
import { requireSession } from "@/server/auth/session";
import {
  exportPersonalDataPackage,
  submitDataSubjectRequest,
} from "@/server/services/customer.service";
import { jsonError, jsonOk, parseJsonBody } from "@/server/http/response";

const schema = z.object({
  requestType: z.enum(["ACCESS_EXPORT", "CORRECTION", "ERASURE"]),
  notes: z.string().trim().max(500).optional(),
});

export async function GET() {
  try {
    const session = await requireSession();
    const pkg = await exportPersonalDataPackage(session.userId);
    return jsonOk(pkg);
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await requireSession();
    const body = await parseJsonBody(req, schema);
    const reqRow = await submitDataSubjectRequest({
      userId: session.userId,
      ...body,
    });
    return jsonOk({ request: reqRow }, 201);
  } catch (err) {
    return jsonError(err);
  }
}
