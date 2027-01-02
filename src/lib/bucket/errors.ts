import "server-only";
import { AuthUnavailableError } from "@/lib/auth/manager";
import { audit } from "@/lib/security/audit";

import { BucketError } from "./client";

/**
 * Turns any failure into a short sentence that can be shown next to the action.
 * What went wrong with the setup goes to the log as a code, not to the user.
 */
export function describeError(error: unknown): string {
  if (error instanceof AuthUnavailableError) return "Can't check your sign-in right now. Try again in a minute.";
  if (!(error instanceof BucketError)) {
    logFailure("internal");
    return "Something went wrong. Try again.";
  }
  switch (error.code) {
    case "not_found":
      return "That item no longer exists. It may have been moved or deleted.";
    case "already_exists":
      return "That name is already taken.";
    case "invalid_input":
      return capitalize(error.message.replace(/^invalid input:\s*/i, ""));
    case "too_large":
      return "That file is too large.";
    case "not_configured":
      logFailure(error.code);
      return "Your bucket isn't set up yet.";
    case "unauthorized":
      logFailure(error.code);
      return "Can't open your bucket right now.";
    case "unavailable":
      logFailure(error.code);
      return "Can't reach your bucket. Try again in a moment.";
    default:
      logFailure(error.code);
      return "That didn't work. Try again.";
  }
}

function logFailure(code: string): void {
  audit({ event: "bucket_error", outcome: "failed", code });
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
