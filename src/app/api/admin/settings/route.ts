import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { jsonOk, jsonError, parseJsonBody, enforceRateLimit } from "@/server/http/response";
import { requireRoles } from "@/server/auth/session";
import { db, platformSettings } from "@/server/db";
import { recordAuditLog } from "@/server/security/audit";

const settingsUpdateSchema = z.object({
  key: z.string().min(1).max(120),
  valueJson: z.record(z.string(), z.unknown()),
  description: z.string().max(400).optional(),
});

/** GET /api/admin/settings — list all platform settings */
export async function GET(req: NextRequest) {
  try {
    enforceRateLimit(req, "admin:settings-get", 60, 60_000);
    await requireRoles(["SUPER_ADMIN"]);
    const rows = await db.select().from(platformSettings);
    return jsonOk(rows);
  } catch (err) {
    return jsonError(err);
  }
}

/** PUT /api/admin/settings — upsert a single setting key */
export async function PUT(req: NextRequest) {
  try {
    enforceRateLimit(req, "admin:settings-update", 20, 60_000);
    const session = await requireRoles(["SUPER_ADMIN"]);
    const body = await parseJsonBody(req, settingsUpdateSchema);

    const [existing] = await db
      .select()
      .from(platformSettings)
      .where(eq(platformSettings.key, body.key))
      .limit(1);

    const [upserted] = await db
      .insert(platformSettings)
      .values({
        key: body.key,
        valueJson: body.valueJson,
        description: body.description ?? body.key,
        updatedBy: session.userId,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: platformSettings.key,
        set: {
          valueJson: body.valueJson,
          ...(body.description && { description: body.description }),
          updatedBy: session.userId,
          updatedAt: new Date(),
        },
      })
      .returning();

    await recordAuditLog({
      actorUserId: session.userId,
      actorRole: "SUPER_ADMIN",
      entityType: "PLATFORM_SETTING",
      entityId: body.key,
      action: "SETTING_UPDATED",
      previousState: existing ? { valueJson: existing.valueJson } : null,
      newState: { valueJson: upserted.valueJson },
    });

    return jsonOk(upserted);
  } catch (err) {
    return jsonError(err);
  }
}
