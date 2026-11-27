import fs from "node:fs/promises";
import path from "node:path";
import { generateOpaqueToken } from "@/server/security/crypto";
import { AppError } from "@/server/security/errors";

const PRIVATE_ROOT = path.resolve(process.cwd(), "storage", "private");
const PUBLIC_UPLOAD_ROOT = path.resolve(process.cwd(), "storage", "uploads");

const ALLOWED_DOC_MIME = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
]);

const ALLOWED_IMAGE_MIME = new Set(["image/jpeg", "image/png", "image/webp"]);

const MAX_DOC_BYTES = 10 * 1024 * 1024; // 10 MB
const MAX_IMAGE_BYTES = 8 * 1024 * 1024; // 8 MB

function extForMime(mime: string): string {
  switch (mime) {
    case "application/pdf":
      return "pdf";
    case "image/png":
      return "png";
    case "image/webp":
      return "webp";
    default:
      return "jpg";
  }
}

function safeResolve(baseDir: string, storageKey: string): string {
  const normalized = storageKey.replace(/^\/+/, "");
  const resolved = path.resolve(baseDir, normalized);
  if (!resolved.startsWith(baseDir + path.sep)) {
    throw new AppError("Invalid file key", 400, "INVALID_STORAGE_KEY");
  }
  return resolved;
}

export async function savePrivateDocument(
  partnerId: string,
  mimeType: string,
  buffer: Buffer
): Promise<{ storageKey: string }> {
  if (!ALLOWED_DOC_MIME.has(mimeType)) {
    throw new AppError(
      "Unsupported document type. Upload PDF, JPEG, PNG, or WebP.",
      400,
      "UNSUPPORTED_MIME"
    );
  }
  if (buffer.byteLength === 0 || buffer.byteLength > MAX_DOC_BYTES) {
    throw new AppError("File size must be between 1 byte and 10 MB.", 400, "FILE_SIZE_INVALID");
  }

  const key = path.posix.join(
    "partners",
    partnerId,
    `${Date.now()}-${generateOpaqueToken(8)}.${extForMime(mimeType)}`
  );
  const absPath = safeResolve(PRIVATE_ROOT, key);
  await fs.mkdir(path.dirname(absPath), { recursive: true });
  await fs.writeFile(absPath, buffer);
  return { storageKey: key };
}

export async function readPrivateDocument(storageKey: string): Promise<Buffer> {
  const absPath = safeResolve(PRIVATE_ROOT, storageKey);
  return fs.readFile(absPath);
}

export async function savePropertyUploadImage(
  propertyId: string,
  mimeType: string,
  buffer: Buffer
): Promise<{ storageKey: string; publicUrl: string }> {
  if (!ALLOWED_IMAGE_MIME.has(mimeType)) {
    throw new AppError(
      "Unsupported image type. Upload JPEG, PNG, or WebP.",
      400,
      "UNSUPPORTED_MIME"
    );
  }
  if (buffer.byteLength === 0 || buffer.byteLength > MAX_IMAGE_BYTES) {
    throw new AppError("Image size must be between 1 byte and 8 MB.", 400, "FILE_SIZE_INVALID");
  }

  const key = path.posix.join(
    "properties",
    propertyId,
    `${Date.now()}-${generateOpaqueToken(8)}.${extForMime(mimeType)}`
  );
  const absPath = safeResolve(PUBLIC_UPLOAD_ROOT, key);
  await fs.mkdir(path.dirname(absPath), { recursive: true });
  await fs.writeFile(absPath, buffer);
  return {
    storageKey: key,
    publicUrl: `/api/files/public/${key}`,
  };
}

export async function readPublicUploadImage(storageKey: string): Promise<{
  buffer: Buffer;
  contentType: string;
}> {
  const absPath = safeResolve(PUBLIC_UPLOAD_ROOT, storageKey);
  const buffer = await fs.readFile(absPath);
  const ext = path.extname(absPath).toLowerCase();
  const contentType =
    ext === ".png"
      ? "image/png"
      : ext === ".webp"
      ? "image/webp"
      : "image/jpeg";
  return { buffer, contentType };
}
