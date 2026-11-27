import { signHmacSha256, verifyHmacSha256 } from "./crypto";

function getSigningSecret(): string {
  return (
    process.env.FILE_SIGNING_SECRET ||
    process.env.SESSION_SECRET ||
    "dev_only_replace_with_32_byte_file_signing_secret_meridian_stays"
  );
}

export function createSignedFileUrl(
  storageKey: string,
  actorUserId: string,
  ttlSeconds = 300
): string {
  const expiresAt = Math.floor(Date.now() / 1000) + ttlSeconds;
  const payload = `${storageKey}|${expiresAt}|${actorUserId}`;
  const sig = signHmacSha256(payload, getSigningSecret());
  const params = new URLSearchParams({
    key: storageKey,
    exp: String(expiresAt),
    uid: actorUserId,
    sig,
  });
  return `/api/files/signed?${params.toString()}`;
}

export function verifySignedFileParams(params: {
  key: string | null;
  exp: string | null;
  uid: string | null;
  sig: string | null;
  currentUserId: string;
}): boolean {
  if (!params.key || !params.exp || !params.uid || !params.sig) return false;
  if (params.uid !== params.currentUserId) return false;
  const expNum = Number(params.exp);
  if (!Number.isFinite(expNum) || expNum < Math.floor(Date.now() / 1000)) {
    return false;
  }
  const payload = `${params.key}|${params.exp}|${params.uid}`;
  return verifyHmacSha256(payload, params.sig, getSigningSecret());
}
