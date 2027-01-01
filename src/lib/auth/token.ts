import { createHmac, timingSafeEqual } from "node:crypto";

import { isBucketScope, type BucketScope } from "@/lib/bucket/scope";

import { ownerEmail } from "./owner";

/*
 * Signed per-file tokens for thumbnails. The image optimizer fetches files
 * without cookies, so a short-lived token in the URL stands in for the session.
 * Personal tokens are signed for the current owner, so they stop working when
 * OWNER_EMAIL changes or is removed.
 * No dependencies on Next.js request APIs so route handlers and pages share it.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const MIN_SECRET_LENGTH = 32;

/**
 * The key for one scope's tokens. Null when SESSION_SECRET is missing or too
 * short to sign anything, and for the personal bucket when there's no owner.
 */
function signingKey(scope: BucketScope): Buffer | null {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < MIN_SECRET_LENGTH) return null;
  let label = "tiny-bucket:files";
  if (scope === "personal") {
    const owner = ownerEmail();
    if (owner === null) return null;
    label = `${label}:owner:${owner}`;
  }
  return createHmac("sha256", secret).update(label).digest();
}

export function isSigningConfigured(): boolean {
  return signingKey("demo") !== null;
}

/**
 * A token that grants read access to one file in one scope for a day or two.
 * The scope is signed in, so a thumbnail from the demo folder can never open a
 * file in the personal bucket. The expiry is rounded to the day so URLs, and the
 * optimizer's cache, stay stable.
 */
export function createFileToken(key: string, scope: BucketScope, now = Date.now()): string {
  const signing = signingKey(scope);
  if (!signing) return "";
  const expiresAt = (Math.floor(now / DAY_MS) + 2) * DAY_MS;
  return `${scope}.${expiresAt}.${sign(signing, `file:${scope}:${expiresAt}:${key}`)}`;
}

/** The bucket the token opens `key` in, or null when it's missing, expired or forged. */
export function verifyFileToken(key: string, token: string | null | undefined, now = Date.now()): BucketScope | null {
  if (!token) return null;
  const [scope, expiresAt, signature, ...rest] = token.split(".");
  if (!isBucketScope(scope) || !expiresAt || !signature || rest.length > 0 || !(Number(expiresAt) > now)) return null;
  const signing = signingKey(scope);
  if (!signing) return null;
  const expected = Buffer.from(sign(signing, `file:${scope}:${expiresAt}:${key}`));
  const actual = Buffer.from(signature);
  return expected.length === actual.length && timingSafeEqual(expected, actual) ? scope : null;
}

function sign(key: Buffer, message: string): string {
  return createHmac("sha256", key).update(message).digest("base64url");
}
