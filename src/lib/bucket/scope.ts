/**
 * Which bucket a request works on. "personal" is the owner's own bucket;
 * "demo" is the separate demo-bucket the shared demo account is limited to.
 */
export type BucketScope = "personal" | "demo";

export function isBucketScope(value: unknown): value is BucketScope {
  return value === "personal" || value === "demo";
}
