"use server";

import { refresh } from "next/cache";

import { NO_ACCESS_MESSAGE } from "@/lib/auth/owner";
import { BucketError } from "@/lib/bucket/client";
import { describeError } from "@/lib/bucket/errors";
import { baseName, isSafePath, parentFolder, toFolderPath, validateName } from "@/lib/bucket/paths";
import type { Change } from "@/lib/bucket/usage";
import { getWorkspace, type Workspace } from "@/lib/bucket/workspace";
import { audit } from "@/lib/security/audit";

export type ActionResult = { ok: true } | { ok: false; error: string };
export type FoldersResult = { ok: true; folders: string[] } | { ok: false; error: string };

/** Pages of 1,000 objects read when collecting folders. */
const MAX_FOLDER_PAGES = 20;

/*
 * Server Actions are public endpoints: each one checks the session and every
 * argument, even though the UI only sends well-formed values. Paths ending in
 * "/" are folders. Each works on the bucket of the account that calls it, and
 * anything that adds to the bucket goes through that account's quota.
 */

/**
 * Every folder in the bucket, sorted, for the "move to" picker. Folders come
 * from empty-folder markers and from the parents of every file, since the
 * bucket only stores keys.
 */
export async function listFolders(): Promise<FoldersResult> {
  const workspace = await currentWorkspace();
  if ("error" in workspace) return workspace;

  const found = new Set<string>();
  const add = (path: string) => {
    for (let current = path; current; current = parentFolder(current)) found.add(current);
  };

  try {
    const { bucket } = workspace;
    let cursor: string | undefined;
    for (let page = 0; page < MAX_FOLDER_PAGES; page += 1) {
      const listing = await bucket.list("", { cursor, recursive: true });
      for (const folder of listing.folders) add(folder.path);
      for (const file of listing.files) add(file.folder);
      if (!listing.nextCursor) break;
      cursor = listing.nextCursor;
    }
  } catch (error) {
    return { ok: false, error: describeError(error) };
  }

  return { ok: true, folders: [...found].filter(isSafePath).toSorted((a, b) => a.localeCompare(b)) };
}

export async function createFolder(parent: string, name: string): Promise<ActionResult> {
  const workspace = await currentWorkspace();
  if ("error" in workspace) return workspace;
  if (!isString(parent, name)) return invalidRequest;
  const nameError = validateName(name);
  if (nameError) return { ok: false, error: nameError };

  const folder = `${toFolderPath(parent)}${name.trim()}/`;
  if (!isSafePath(folder)) return invalidRequest;
  const change = { type: "folder", path: folder } as const;
  return runGuarded(workspace, change, { event: "create_folder" }, () => workspace.bucket.createFolder(folder));
}

export async function renameItem(path: string, name: string): Promise<ActionResult> {
  const workspace = await currentWorkspace();
  if ("error" in workspace) return workspace;
  if (!isString(path, name) || !path) return invalidRequest;
  const nameError = validateName(name);
  if (nameError) return { ok: false, error: nameError };

  const isFolder = path.endsWith("/");
  const to = `${parentFolder(path)}${name.trim()}${isFolder ? "/" : ""}`;
  if (!isSafePath(path) || !isSafePath(to)) return invalidRequest;
  if (to === path) return { ok: true };
  // Renaming keeps an item where it is, so it can't add to the bucket.
  return run(workspace, { event: "rename", path, to }, () => workspace.bucket.move({ from: path, to }));
}

export async function moveItem(path: string, destination: string): Promise<ActionResult> {
  const workspace = await currentWorkspace();
  if ("error" in workspace) return workspace;
  if (!isString(path, destination) || !path) return invalidRequest;

  const isFolder = path.endsWith("/");
  const folder = toFolderPath(destination);
  if (!isSafePath(path) || !isSafePath(folder)) {
    return { ok: false, error: "That folder path isn't valid. Use names separated by “/”." };
  }
  if (folder === parentFolder(path)) return { ok: false, error: "It's already in that folder." };
  if (isFolder && folder.startsWith(path)) return { ok: false, error: "A folder can't be moved inside itself." };

  const to = `${folder}${baseName(path)}${isFolder ? "/" : ""}`;
  const change = { type: "move", from: path, to } as const;
  return runGuarded(workspace, change, { event: "move", path, to }, () => workspace.bucket.move({ from: path, to }));
}

export async function deleteItem(path: string): Promise<ActionResult> {
  const workspace = await currentWorkspace();
  if ("error" in workspace) return workspace;
  if (!isString(path) || !path || !isSafePath(path)) return invalidRequest;
  const { bucket } = workspace;
  return run(workspace, { event: "delete", path }, () =>
    path.endsWith("/") ? bucket.deleteFolder(path) : bucket.deleteFile(path),
  );
}

const invalidRequest: ActionResult = { ok: false, error: "That request isn't valid. Refresh and try again." };
const signedOut = { ok: false, error: "You've been signed out. Refresh the page to sign in again." } as const;

/** The caller's workspace, or the reason there isn't one (signed out, refused, or the bucket isn't set up). */
async function currentWorkspace(): Promise<Workspace | { ok: false; error: string }> {
  try {
    const workspace = await getWorkspace();
    if (workspace === "refused") return { ok: false, error: NO_ACCESS_MESSAGE };
    return workspace ?? signedOut;
  } catch (error) {
    return { ok: false, error: describeError(error) };
  }
}

function isString(...values: unknown[]): boolean {
  return values.every((value) => typeof value === "string");
}

/** What the security log says about a change. Paths are only written for the owner. */
type Logged = { event: "create_folder" } | { event: "delete" | "move" | "rename"; path: string; to?: string };

function record({ scope, userId }: Workspace, logged: Logged, outcome: "ok" | "denied" | "failed", code?: string) {
  audit({ ...logged, outcome, scope, userId, code });
}

const codeOf = (error: unknown) => (error instanceof BucketError ? error.code : "internal");

async function run(workspace: Workspace, logged: Logged, task: () => Promise<unknown>): Promise<ActionResult> {
  try {
    await task();
  } catch (error) {
    record(workspace, logged, "failed", codeOf(error));
    return { ok: false, error: describeError(error) };
  }
  record(workspace, logged, "ok");
  refresh();
  return { ok: true };
}

/** Like `run`, but only when the account's quota allows the change. The reason comes back as the error. */
async function runGuarded(
  workspace: Workspace,
  change: Change,
  logged: Logged,
  task: () => Promise<unknown>,
): Promise<ActionResult> {
  try {
    const guarded = await workspace.quota.guard(change, task);
    if (!guarded.ok) {
      record(workspace, logged, "denied", "demo_limit");
      return { ok: false, error: guarded.error };
    }
  } catch (error) {
    record(workspace, logged, "failed", codeOf(error));
    return { ok: false, error: describeError(error) };
  }
  record(workspace, logged, "ok");
  refresh();
  return { ok: true };
}
