import "server-only";
import { redirect } from "next/navigation";

import { isDemoSession } from "@/lib/auth/demo";
import { getSession } from "@/lib/auth/session";

import { getBucket, type BucketClient } from "./client";
import { DEMO_LIMITS, DemoQuota, UnlimitedQuota, type QuotaPolicy } from "./quota";
import type { BucketScope } from "./scope";
import type { Snapshot } from "./usage";

/*
 * A workspace is the bucket a signed-in account works on, with the limits that
 * come with it. The demo account gets its own folder inside the owner's bucket
 * and a small allowance; the owner gets the whole bucket without limits. Every page,
 * Server Action and route handler asks for its workspace instead of picking a
 * bucket itself, so one account can't reach the other's files.
 */

export type Workspace = {
  readonly scope: BucketScope;
  readonly bucket: BucketClient;
  readonly quota: QuotaPolicy;
};

/** More than the demo's limits could ever fill: a longer listing means the bucket is full. */
const SNAPSHOT_PAGE_SIZE = 100;

async function loadSnapshot(bucket: BucketClient): Promise<Snapshot> {
  const listing = await bucket.list("", { recursive: true, limit: SNAPSHOT_PAGE_SIZE });
  return {
    files: listing.files.map((file) => ({ key: file.key, size: file.size })),
    folders: listing.folders.map((folder) => folder.path),
    complete: listing.nextCursor === null,
  };
}

const workspaces = new Map<BucketScope, Workspace>();

/** One workspace per scope for the whole process, so the demo's checks share one queue. */
export function workspaceFor(scope: BucketScope): Workspace {
  const cached = workspaces.get(scope);
  if (cached) return cached;
  const bucket = getBucket(scope);
  const quota = scope === "demo" ? new DemoQuota(DEMO_LIMITS, () => loadSnapshot(bucket)) : new UnlimitedQuota();
  const workspace: Workspace = { scope, bucket, quota };
  workspaces.set(scope, workspace);
  return workspace;
}

/** The signed-in account's workspace, or null when nobody is signed in. */
export async function getWorkspace(): Promise<Workspace | null> {
  const session = await getSession();
  if (!session) return null;
  return workspaceFor(isDemoSession(session) ? "demo" : "personal");
}

/** Sends signed-out visitors to the login page. */
export async function requireWorkspace(): Promise<Workspace> {
  const workspace = await getWorkspace();
  if (!workspace) redirect("/login");
  return workspace;
}
