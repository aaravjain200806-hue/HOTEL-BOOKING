import { NextRequest } from "next/server";
import { and, eq } from "drizzle-orm";
import { db, properties, propertyDocuments, propertyImages } from "@/server/db";
import { requireRoles } from "@/server/auth/session";
import {
  savePrivateDocument,
  savePropertyUploadImage,
} from "@/server/integrations/storage";
import { createSignedFileUrl } from "@/server/security/signed-files";
import { jsonError, jsonOk } from "@/server/http/response";
import { AppError } from "@/server/security/errors";
import { verifySameOriginRequest } from "@/server/security/rate-limit";

export async function POST(req: NextRequest) {
  try {
    if (!verifySameOriginRequest(req)) {
      throw new AppError("Origin mismatch", 403, "CSRF_ORIGIN_MISMATCH");
    }
    const session = await requireRoles(["PARTNER_OWNER", "PARTNER_MANAGER", "SUPER_ADMIN"]);
    const partnerId = session.partnerIds[0];
    if (!partnerId) throw new AppError("Partner organization required.", 400, "PARTNER_REQUIRED");

    const form = await req.formData();
    const kind = String(form.get("kind") || "IMAGE"); // IMAGE | DOCUMENT
    const propertyId = form.get("propertyId") ? String(form.get("propertyId")) : null;
    const file = form.get("file");

    if (!(file instanceof File)) {
      throw new AppError("Please select a file to upload.", 400, "FILE_REQUIRED");
    }

    if (propertyId) {
      const [prop] = await db
        .select({ id: properties.id })
        .from(properties)
        .where(and(eq(properties.id, propertyId), eq(properties.partnerId, partnerId)))
        .limit(1);
      if (!prop) throw new AppError("Property access denied.", 403, "FORBIDDEN");
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    if (kind === "DOCUMENT") {
      const documentType = String(form.get("documentType") || "TRADE_LICENSE");
      const saved = await savePrivateDocument(partnerId, file.type, buffer);
      const [doc] = await db
        .insert(propertyDocuments)
        .values({
          partnerId,
          propertyId,
          documentType,
          fileName: file.name,
          storageKey: saved.storageKey,
          mimeType: file.type,
          fileSizeBytes: buffer.byteLength,
          status: "PENDING",
          uploadedBy: session.userId,
        })
        .returning();

      return jsonOk(
        {
          document: doc,
          signedPreviewUrl: createSignedFileUrl(saved.storageKey, session.userId),
        },
        201
      );
    }

    if (!propertyId) {
      throw new AppError("propertyId is required when uploading property photos.", 400, "PROPERTY_ID_REQUIRED");
    }
    const category = String(form.get("category") || "EXTERIOR");
    const altText = String(form.get("altText") || file.name);
    const saved = await savePropertyUploadImage(propertyId, file.type, buffer);

    const [img] = await db
      .insert(propertyImages)
      .values({
        propertyId,
        category,
        url: saved.publicUrl,
        altText,
        sortOrder: 99,
        isPrimary: false,
        status: "APPROVED",
      })
      .returning();

    return jsonOk({ image: img }, 201);
  } catch (err) {
    return jsonError(err);
  }
}
