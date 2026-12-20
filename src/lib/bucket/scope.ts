/**
 * Which part of the bucket a request works on. "personal" is the owner's whole
 * bucket; "demo" is the DEMO_FOLDER inside it, the only part the shared demo
 * account can see.
 */
export type BucketScope = "personal" | "demo";

/** The folder in the owner's bucket that holds everything of the demo account. */
export const DEMO_FOLDER = "demo-bucket/";

export function isBucketScope(value: unknown): value is BucketScope {
  return value === "personal" || value === "demo";
}
