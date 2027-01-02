import "server-only";
import type { AuthErrorCode } from "@/lib/auth/manager";
import type { BucketErrorCode } from "@/lib/bucket/client";
import type { BucketScope } from "@/lib/bucket/scope";

/*
 * Security events, one JSON line each, for Vercel's logs. Every event lists the
 * fields it may carry, so an email, password, token or URL has nowhere to go.
 */

type Outcome = "ok" | "denied" | "failed";

type Who = { scope?: BucketScope; userId?: string; code?: string };

export type AuditEvent =
  | { event: "sign_in" | "demo_sign_in" | "sign_up"; outcome: Outcome; userId?: string; code?: string }
  | { event: "sign_out"; outcome: "ok" | "failed" }
  | { event: "bucket_error"; outcome: "failed"; code: string }
  | { event: "access"; outcome: "denied" | "failed"; userId?: string; code: string }
  | ({ event: "upload" | "create_folder"; outcome: Outcome } & Who)
  /** `path` and `to` are only written for the owner's bucket. */
  | ({ event: "delete" | "move" | "rename"; outcome: Outcome; path: string; to?: string } & Who);

type OurCode = AuthErrorCode | BucketErrorCode | "rate_limited" | "demo_limit" | "forbidden" | "refused" | "signed_out";

/** Codes are checked when written: some come unchecked from the proxy's JSON. */
const CODES: Record<OurCode, true> = {
  invalid_credentials: true,
  email_not_verified: true,
  user_exists: true,
  weak_password: true,
  banned: true,
  rate_limited: true,
  unavailable: true,
  not_configured: true,
  invalid_input: true,
  not_found: true,
  already_exists: true,
  invalid_range: true,
  too_large: true,
  unauthorized: true,
  internal: true,
  demo_limit: true,
  forbidden: true,
  refused: true,
  signed_out: true,
};

type Fields = Who & { event: string; outcome: Outcome; path?: string; to?: string };

export function audit(entry: AuditEvent): void {
  const { event, outcome, scope, userId, code, path, to } = entry as Fields;
  const owners = scope === "personal";
  const line = JSON.stringify({
    time: new Date().toISOString(),
    event,
    outcome,
    scope,
    userId,
    code: code === undefined || Object.hasOwn(CODES, code) ? code : "internal",
    path: owners ? path : undefined,
    to: owners ? to : undefined,
  });
  if (outcome !== "ok") return console.warn(line);
  // oxlint-disable-next-line eslint/no-console -- A success is information, not a warning.
  console.info(line);
}
