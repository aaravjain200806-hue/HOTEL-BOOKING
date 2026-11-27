import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db, propertyDocuments } from "@/server/db";
import { requireSession } from "@/server/auth/session";
import { verifySignedFileParams } from "@/server/security/signed-files";
import { readPrivateDocument } from "@/server/integrations/storage";
import { jsonError } from "@/server/http/response";
import { AppError } from "@/server/security/errors";

export async function GET(req: NextRequest) {
  try {
    const session = await requireSession();
    const sp = req.nextUrl.searchParams;
    const key = sp.get("key");
    const valid = verifySignedFileParams({
      key,
      exp: sp.get("exp"),
      uid: sp.get("uid"),
      sig: sp.get("sig"),
      currentUserId: session.userId,
    });

    if (!valid || !key) {
      throw new AppError("Signed document link is invalid or expired.", 403, "SIGNED_URL_INVALID");
    }

    const [doc] = await db
      .select()
      .from(propertyDocuments)
      .where(eq(propertyDocuments.storageKey, key))
      .limit(1);

    if (!doc) throw new AppError("Document not found.", 404, "DOC_NOT_FOUND");
    if (!session.roles.includes("SUPER_ADMIN") && !session.partnerIds.includes(doc.partnerId)) {
      throw new AppError("Access denied.", 403, "FORBIDDEN");
    }

    const buffer = await readPrivateDocument(key);
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": doc.mimeType,
        "Content-Disposition": `inline; filename="${doc.fileName.replace(/"/g, "")}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    return jsonError(err);
  }
}
