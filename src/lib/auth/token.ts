import { createHmac, timingSafeEqual } from "node:crypto";

import { isBucketScope, type BucketScope } from "@/lib/bucket/scope";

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
 * A token that grants read access to one file in one scope for a day or two.
 * The scope is signed in, so a thumbnail from the demo folder can never open a
 * file in the personal bucket. The expiry is rounded to the day so URLs, and the
 * optimizer's cache, stay stable.
 */
export function createFileToken(key: string, scope: BucketScope, now = Date.now()): string {
  const signing = signingKey();
  if (!signing) return "";
  const expiresAt = (Math.floor(now / DAY_MS) + 2) * DAY_MS;
  return `${scope}.${expiresAt}.${sign(signing, `file:${scope}:${expiresAt}:${key}`)}`;
}

/** The bucket the token opens `key` in, or null when it's missing, expired or forged. */
export function verifyFileToken(key: string, token: string | null | undefined, now = Date.now()): BucketScope | null {
  const signing = signingKey();
  if (!signing || !token) return null;
  const [scope, expiresAt, signature, ...rest] = token.split(".");
  if (!isBucketScope(scope) || !expiresAt || !signature || rest.length > 0 || !(Number(expiresAt) > now)) return null;
  const expected = Buffer.from(sign(signing, `file:${scope}:${expiresAt}:${key}`));
  const actual = Buffer.from(signature);
  return expected.length === actual.length && timingSafeEqual(expected, actual) ? scope : null;
}

function sign(key: Buffer, message: string): string {
  return createHmac("sha256", key).update(message).digest("base64url");
}
