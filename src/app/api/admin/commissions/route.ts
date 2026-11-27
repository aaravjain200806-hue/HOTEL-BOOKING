import { NextRequest } from "next/server";
import { eq, desc } from "drizzle-orm";
import { z } from "zod";
import { jsonOk, jsonError, parseJsonBody, enforceRateLimit } from "@/server/http/response";
import { requireRoles } from "@/server/auth/session";
import { db, commissionRules } from "@/server/db";
import { commissionRuleSchema } from "@/lib/validation/schemas";
import { AppError } from "@/server/security/errors";
import { recordAuditLog } from "@/server/security/audit";

/** GET /api/admin/commissions */
export async function GET(req: NextRequest) {
  try {
    enforceRateLimit(req, "admin:commissions-list", 60, 60_000);
    await requireRoles(["SUPER_ADMIN"]);
    const rows = await db.select().from(commissionRules).orderBy(desc(commissionRules.createdAt));
    return jsonOk(rows);
  } catch (err) {
    return jsonError(err);
  }
}

/** POST /api/admin/commissions — create a commission rule */
export async function POST(req: NextRequest) {
  try {
    enforceRateLimit(req, "admin:commission-create", 20, 60_000);
    const session = await requireRoles(["SUPER_ADMIN"]);
    const body = await parseJsonBody(req, commissionRuleSchema);

    const [inserted] = await db
      .insert(commissionRules)
      .values({
        name: body.name,
        scope: body.scope,
        partnerId: body.partnerId ?? null,
        propertyId: body.propertyId ?? null,
        ruleType: body.ruleType,
        basisPoints: body.basisPoints,
        fixedMinor: body.fixedMinor,
        effectiveFrom: body.effectiveFrom,
        effectiveTo: body.effectiveTo ?? null,
        isActive: body.isActive,
        createdBy: session.userId,
      })
      .returning();

    await recordAuditLog({
      actorUserId: session.userId,
      actorRole: "SUPER_ADMIN",
      entityType: "COMMISSION_RULE",
      entityId: inserted.id,
      action: "COMMISSION_RULE_CREATED",
      newState: { name: inserted.name, scope: inserted.scope, basisPoints: inserted.basisPoints },
    });

    return jsonOk(inserted, 201);
  } catch (err) {
    return jsonError(err);
  }
}

/** PATCH /api/admin/commissions — update (deactivate or change) a rule */
export async function PATCH(req: NextRequest) {
  try {
    enforceRateLimit(req, "admin:commission-update", 20, 60_000);
    const session = await requireRoles(["SUPER_ADMIN"]);

    const patchSchema = commissionRuleSchema.partial().extend({
      id: z.string().uuid(),
    });
    const body = await parseJsonBody(req, patchSchema);

    const [existing] = await db
      .select()
      .from(commissionRules)
      .where(eq(commissionRules.id, body.id))
      .limit(1);
    if (!existing) throw new AppError("Commission rule not found.", 404, "COMMISSION_NOT_FOUND");

    const [updated] = await db
      .update(commissionRules)
      .set({
        ...(body.isActive !== undefined && { isActive: body.isActive }),
        ...(body.basisPoints !== undefined && { basisPoints: body.basisPoints }),
        ...(body.effectiveTo !== undefined && { effectiveTo: body.effectiveTo }),
        ...(body.name !== undefined && { name: body.name }),
      })
      .where(eq(commissionRules.id, body.id))
      .returning();

    await recordAuditLog({
      actorUserId: session.userId,
      actorRole: "SUPER_ADMIN",
      entityType: "COMMISSION_RULE",
      entityId: body.id,
      action: "COMMISSION_RULE_UPDATED",
      previousState: { isActive: existing.isActive, basisPoints: existing.basisPoints },
      newState: { isActive: updated.isActive, basisPoints: updated.basisPoints },
    });

    return jsonOk(updated);
  } catch (err) {
    return jsonError(err);
  }
}
