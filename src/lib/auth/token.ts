import { createHmac, timingSafeEqual } from "node:crypto";

/*
 * Signed tokens for the single-password login. No dependencies on Next.js
 * request APIs so Proxy, route handlers and Server Actions can all use it.
 */

export const SESSION_COOKIE = "tb_session";
/** Sessions can't be revoked one by one, so they are kept fairly short. */
export const SESSION_MAX_AGE_SECONDS = 7 * 24 * 60 * 60;

const DAY_MS = 24 * 60 * 60 * 1000;
const MIN_SECRET_LENGTH = 32;
/** Short passwords are refused so the login can't be guessed quickly. */
export const MIN_PASSWORD_LENGTH = 12;

/**
 * The signing key mixes SESSION_SECRET with APP_PASSWORD, so changing either
 * one signs everybody out. Returns null when login isn't configured.
 */
function signingKey(): Buffer | null {
  const password = process.env.APP_PASSWORD;
  const secret = process.env.SESSION_SECRET;
  if (!password || password.length < MIN_PASSWORD_LENGTH || !secret || secret.length < MIN_SECRET_LENGTH) {
    return null;
  }
  return createHmac("sha256", secret).update(password).digest();
}

export function isAuthConfigured(): boolean {
  return signingKey() !== null;
}

/** Compares a typed password with APP_PASSWORD in constant time. */
export function checkPassword(input: string): boolean {
  const key = signingKey();
  const password = process.env.APP_PASSWORD;
  if (!key || !password) return false;
  // Hash both sides so the comparison doesn't leak the password length.
  const digest = (value: string) => createHmac("sha256", key).update(value).digest();
  return timingSafeEqual(digest(input), digest(password));
}

/** A session token: "<expiresAtMs>.<signature>". */
export function createSessionToken(now = Date.now()): { token: string; expires: Date } {
  const key = signingKey();
  if (!key) throw new Error("Login isn't configured: set APP_PASSWORD and SESSION_SECRET.");
  const expiresAt = now + SESSION_MAX_AGE_SECONDS * 1000;
  return { token: `${expiresAt}.${sign(key, `session:${expiresAt}`)}`, expires: new Date(expiresAt) };
}

export function verifySessionToken(token: string | null | undefined, now = Date.now()): boolean {
  return verify(token, (expiresAt) => `session:${expiresAt}`, now);
}

/**
 * A token that grants read access to one file for a day or two. Used for
 * thumbnails, because the image optimizer fetches them without cookies. The
 * expiry is rounded to the day so URLs, and the optimizer's cache, stay stable.
 */
export function createFileToken(key: string, now = Date.now()): string {
  const signing = signingKey();
  if (!signing) return "";
  const expiresAt = (Math.floor(now / DAY_MS) + 2) * DAY_MS;
  return `${expiresAt}.${sign(signing, `file:${expiresAt}:${key}`)}`;
}

export function verifyFileToken(key: string, token: string | null | undefined, now = Date.now()): boolean {
  return verify(token, (expiresAt) => `file:${expiresAt}:${key}`, now);
}

function verify(token: string | null | undefined, message: (expiresAt: string) => string, now: number): boolean {
  const key = signingKey();
  if (!key || !token) return false;
  const [expiresAt, signature, ...rest] = token.split(".");
  if (!expiresAt || !signature || rest.length > 0 || !(Number(expiresAt) > now)) return false;
  const expected = Buffer.from(sign(key, message(expiresAt)));
  const actual = Buffer.from(signature);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

function sign(key: Buffer, message: string): string {
  return createHmac("sha256", key).update(message).digest("base64url");
}
