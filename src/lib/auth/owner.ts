import type { AppSession } from "./manager";

type Env = Record<string, string | undefined>;

/** What an account that may not open the bucket is told. */
export const NO_ACCESS_MESSAGE = "This account can't open this bucket.";

/** The email of the account that owns the bucket, or null when this deployment names none. */
export function ownerEmail(env: Env = process.env): string | null {
  return env.OWNER_EMAIL?.trim().toLowerCase() || null;
}

/**
 * Whether a session belongs to the owner: Auth Manager verified its email and
 * it is the configured one. Sign-up is public, so without `OWNER_EMAIL` nobody
 * is the owner.
 */
export function isOwnerSession(session: AppSession, env: Env = process.env): boolean {
  const owner = ownerEmail(env);
  // The session is unchecked JSON from Auth Manager: only a real `true` counts.
  const verified: unknown = session.user.emailVerified;
  if (owner === null || verified !== true) return false;
  return session.user.email.trim().toLowerCase() === owner;
}
