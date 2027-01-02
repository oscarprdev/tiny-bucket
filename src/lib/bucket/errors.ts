import "server-only";
import { AuthUnavailableError } from "@/lib/auth/manager";

import { BucketError } from "./client";

/** Turns any failure into a short sentence that can be shown next to the action. */
export function describeError(error: unknown): string {
  if (error instanceof AuthUnavailableError) return "Can't check your sign-in right now. Try again in a minute.";
  if (!(error instanceof BucketError)) {
    if (error instanceof Error && /\bR2_PROXY_/.test(error.message)) return error.message;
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
    case "unauthorized":
      return "The proxy rejected the API key. Check R2_PROXY_API_KEY.";
    case "unavailable":
      return "Can't reach your bucket. Check the proxy and R2_PROXY_URL.";
    default:
      return "That didn't work. Try again.";
  }
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
