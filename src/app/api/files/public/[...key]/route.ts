import { NextRequest, NextResponse } from "next/server";
import { readPublicUploadImage } from "@/server/integrations/storage";
import { jsonError } from "@/server/http/response";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ key: string[] }> }
) {
  try {
    const { key } = await context.params;
    const storageKey = key.join("/");
    const { buffer, contentType } = await readPublicUploadImage(storageKey);
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "public, max-age=86400",
      },
    });
  } catch (err) {
    return jsonError(err);
  }
}
