import "server-only";
import { redirect } from "next/navigation";

import { isDemoSession } from "@/lib/auth/demo";
import { AuthUnavailableError, type AppSession } from "@/lib/auth/manager";
import { isOwnerSession } from "@/lib/auth/owner";
import { getSession } from "@/lib/auth/session";
import { audit } from "@/lib/security/audit";

import { getBucket, type BucketClient } from "./client";
import { DEMO_LIMITS, DemoQuota, UnlimitedQuota, type QuotaPolicy } from "./quota";
import type { BucketScope } from "./scope";
import type { Snapshot } from "./usage";

/*
 * A workspace is the bucket a signed-in account works on, with the limits that
 * come with it. The demo account gets its own folder inside the owner's bucket
 * and a small allowance; the owner gets the whole bucket without limits; every
 * other account is refused. Every page, Server Action and route handler asks for
 * its workspace instead of picking a bucket itself, so one account can't reach
 * another's files.
 */

export type Workspace = {
  readonly scope: BucketScope;
  readonly bucket: BucketClient;
  readonly quota: QuotaPolicy;
  /** Who is asking, for the security log. Never set on the cached workspace, which everyone shares. */
  readonly userId?: string;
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

/**
 * The signed-in account's workspace, "refused" when the account may not open any,
 * or null when nobody is signed in. The demo check comes first, so the demo
 * account can never be taken for the owner.
 */
export async function getWorkspace(): Promise<Workspace | "refused" | null> {
  let session: AppSession | null;
  try {
    session = await getSession();
  } catch (error) {
    if (error instanceof AuthUnavailableError) audit({ event: "access", outcome: "failed", code: "unavailable" });
    throw error;
  }
  if (!session) {
    audit({ event: "access", outcome: "denied", code: "signed_out" });
    return null;
  }
  const userId = session.user.id;
  if (isDemoSession(session)) return { ...workspaceFor("demo"), userId };
  if (isOwnerSession(session)) return { ...workspaceFor("personal"), userId };
  audit({ event: "access", outcome: "denied", code: "refused", userId });
  return "refused";
}

/** Sends signed-out visitors to the login page. A refusal is the caller's to show. */
export async function requireWorkspace(): Promise<Workspace | "refused"> {
  const workspace = await getWorkspace();
  if (!workspace) redirect("/login");
  return workspace;
}
