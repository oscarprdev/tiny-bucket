import "server-only";
import { BucketError } from "./client";

/** Turns any failure into a short sentence that can be shown next to the action. */
export function describeError(error: unknown): string {
  if (!(error instanceof BucketError)) {
    if (error instanceof Error && /\b(R2|DEMO)_PROXY_/.test(error.message)) return error.message;
    return "Something went wrong. Try again.";
  }
  switch (error.code) {
    case "not_found":
      return "That item no longer exists. It may have been moved or deleted.";
    case "already_exists":
      return "Something with that name is already here.";
    case "invalid_input":
      return capitalize(error.message.replace(/^invalid input:\s*/i, ""));
    case "too_large":
      return "That file is larger than the proxy allows.";
    case "unauthorized":
      return "The proxy rejected the API key. Check R2_PROXY_API_KEY.";
    case "unavailable":
      return "Can't reach the bucket proxy. Check that it's running and R2_PROXY_URL is right.";
    default:
      return "The proxy couldn't finish that. Try again.";
  }
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
