import { NextRequest } from "next/server";
import { eq, desc } from "drizzle-orm";
import { z } from "zod";
import { jsonOk, jsonError, parseJsonBody, enforceRateLimit } from "@/server/http/response";
import { requireRoles } from "@/server/auth/session";
import { db, coupons } from "@/server/db";
import { couponCreateSchema } from "@/lib/validation/schemas";
import { AppError } from "@/server/security/errors";
import { recordAuditLog } from "@/server/security/audit";

/** GET /api/admin/coupons — list all coupons */
export async function GET(req: NextRequest) {
  try {
    enforceRateLimit(req, "admin:coupons-list", 60, 60_000);
    await requireRoles(["SUPER_ADMIN", "SUPPORT_AGENT"]);
    const rows = await db.select().from(coupons).orderBy(desc(coupons.createdAt));
    return jsonOk(rows);
  } catch (err) {
    return jsonError(err);
  }
}

/** POST /api/admin/coupons — create a coupon */
export async function POST(req: NextRequest) {
  try {
    enforceRateLimit(req, "admin:coupon-create", 20, 60_000);
    const session = await requireRoles(["SUPER_ADMIN"]);
    const body = await parseJsonBody(req, couponCreateSchema);

    const [inserted] = await db
      .insert(coupons)
      .values({
        code: body.code,
        title: body.title,
        discountType: body.discountType,
        discountValue: body.discountValue,
        minBookingMinor: body.minBookingMinor,
        maxDiscountMinor: body.maxDiscountMinor ?? null,
        startsAt: new Date(body.startsAt),
        expiresAt: new Date(body.expiresAt),
        usageLimitTotal: body.usageLimitTotal ?? null,
        usageLimitPerUser: body.usageLimitPerUser,
        eligiblePropertyId: body.eligiblePropertyId ?? null,
        isActive: body.isActive,
        createdBy: session.userId,
      })
      .returning();

    await recordAuditLog({
      actorUserId: session.userId,
      actorRole: "SUPER_ADMIN",
      entityType: "COUPON",
      entityId: inserted.id,
      action: "COUPON_CREATED",
      newState: { code: inserted.code, discountType: inserted.discountType },
    });

    return jsonOk(inserted, 201);
  } catch (err) {
    return jsonError(err);
  }
}

/** PATCH /api/admin/coupons — toggle or update a coupon */
export async function PATCH(req: NextRequest) {
  try {
    enforceRateLimit(req, "admin:coupon-update", 20, 60_000);
    const session = await requireRoles(["SUPER_ADMIN"]);

    const patchSchema = couponCreateSchema.partial().extend({
      id: z.string().uuid(),
    });
    const body = await parseJsonBody(req, patchSchema);

    const [existing] = await db.select().from(coupons).where(eq(coupons.id, body.id)).limit(1);
    if (!existing) throw new AppError("Coupon not found.", 404, "COUPON_NOT_FOUND");

    const [updated] = await db
      .update(coupons)
      .set({
        ...(body.title !== undefined && { title: body.title }),
        ...(body.isActive !== undefined && { isActive: body.isActive }),
        ...(body.expiresAt !== undefined && { expiresAt: new Date(body.expiresAt) }),
        ...(body.usageLimitTotal !== undefined && { usageLimitTotal: body.usageLimitTotal }),
      })
      .where(eq(coupons.id, body.id))
      .returning();

    await recordAuditLog({
      actorUserId: session.userId,
      actorRole: "SUPER_ADMIN",
      entityType: "COUPON",
      entityId: body.id,
      action: "COUPON_UPDATED",
      previousState: { isActive: existing.isActive },
      newState: { isActive: updated.isActive },
    });

    return jsonOk(updated);
  } catch (err) {
    return jsonError(err);
  }
}
