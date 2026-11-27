import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import {
  db,
  consentRecords,
  customers,
  notificationPreferences,
  savedTravellers,
  userProfiles,
} from "@/server/db";
import { requireSession } from "@/server/auth/session";
import { getCustomerProfileData } from "@/server/services/customer.service";
import { jsonError, jsonOk, parseJsonBody } from "@/server/http/response";

const updateSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  city: z.string().trim().max(100).optional(),
  state: z.string().trim().max(100).optional(),
  preferredCurrency: z.enum(["INR", "USD", "EUR", "GBP"]).optional(),
  gstNumber: z.string().trim().max(20).optional().nullable(),
  billingAddress: z.string().trim().max(300).optional().nullable(),
  notificationPrefs: z
    .object({
      bookingEmail: z.boolean(),
      bookingSms: z.boolean(),
      promotionalEmail: z.boolean(),
      promotionalSms: z.boolean(),
      whatsappTransactional: z.boolean(),
    })
    .optional(),
  addTraveller: z
    .object({
      fullName: z.string().trim().min(2).max(120),
      relation: z.string().trim().min(2).max(40),
      age: z.number().int().min(0).max(120).optional(),
      isChild: z.boolean().default(false),
    })
    .optional(),
  removeTravellerId: z.string().uuid().optional(),
});

export async function GET() {
  try {
    const session = await requireSession();
    const profile = await getCustomerProfileData(session.userId);
    return jsonOk(profile);
  } catch (err) {
    return jsonError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const session = await requireSession();
    const body = await parseJsonBody(req, updateSchema);

    if (body.fullName || body.city !== undefined || body.state !== undefined || body.preferredCurrency) {
      await db
        .update(userProfiles)
        .set({
          ...(body.fullName ? { fullName: body.fullName } : {}),
          ...(body.city !== undefined ? { city: body.city || null } : {}),
          ...(body.state !== undefined ? { state: body.state || null } : {}),
          ...(body.preferredCurrency ? { preferredCurrency: body.preferredCurrency } : {}),
          updatedAt: new Date(),
        })
        .where(eq(userProfiles.userId, session.userId));
    }

    if (body.fullName || body.gstNumber !== undefined || body.billingAddress !== undefined) {
      await db
        .update(customers)
        .set({
          ...(body.fullName ? { fullName: body.fullName } : {}),
          ...(body.gstNumber !== undefined ? { gstNumber: body.gstNumber } : {}),
          ...(body.billingAddress !== undefined ? { billingAddress: body.billingAddress } : {}),
          updatedAt: new Date(),
        })
        .where(eq(customers.userId, session.userId));
    }

    if (body.notificationPrefs) {
      await db
        .insert(notificationPreferences)
        .values({
          userId: session.userId,
          ...body.notificationPrefs,
        })
        .onConflictDoUpdate({
          target: notificationPreferences.userId,
          set: { ...body.notificationPrefs, updatedAt: new Date() },
        });

      await db.insert(consentRecords).values({
        userId: session.userId,
        purpose: "MARKETING_EMAIL",
        granted: body.notificationPrefs.promotionalEmail,
        policyVersion: "2026.1",
      });
    }

    if (body.addTraveller && session.customerId) {
      await db.insert(savedTravellers).values({
        customerId: session.customerId,
        ...body.addTraveller,
      });
    }

    if (body.removeTravellerId && session.customerId) {
      await db
        .delete(savedTravellers)
        .where(eq(savedTravellers.id, body.removeTravellerId));
    }

    const updated = await getCustomerProfileData(session.userId);
    return jsonOk(updated);
  } catch (err) {
    return jsonError(err);
  }
}
