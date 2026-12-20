import { createHmac, timingSafeEqual } from "node:crypto";

/*
 * Signed per-file tokens for thumbnails. The image optimizer fetches files
 * without cookies, so a short-lived token in the URL stands in for the session.
 * No dependencies on Next.js request APIs so route handlers and pages share it.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const MIN_SECRET_LENGTH = 32;

/** Returns null when SESSION_SECRET is missing or too short to sign anything. */
function signingKey(): Buffer | null {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < MIN_SECRET_LENGTH) return null;
  return createHmac("sha256", secret).update("tiny-bucket:files").digest();
}

export function isSigningConfigured(): boolean {
  return signingKey() !== null;
}

/**
 * A token that grants read access to one file for a day or two. The expiry is
 * rounded to the day so URLs, and the optimizer's cache, stay stable.
 */
export function createFileToken(key: string, now = Date.now()): string {
  const signing = signingKey();
  if (!signing) return "";
  const expiresAt = (Math.floor(now / DAY_MS) + 2) * DAY_MS;
  return `${expiresAt}.${sign(signing, `file:${expiresAt}:${key}`)}`;
}

export function verifyFileToken(key: string, token: string | null | undefined, now = Date.now()): boolean {
  const signing = signingKey();
  if (!signing || !token) return false;
  const [expiresAt, signature, ...rest] = token.split(".");
  if (!expiresAt || !signature || rest.length > 0 || !(Number(expiresAt) > now)) return false;
  const expected = Buffer.from(sign(signing, `file:${expiresAt}:${key}`));
  const actual = Buffer.from(signature);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

function sign(key: Buffer, message: string): string {
  return createHmac("sha256", key).update(message).digest("base64url");
}
