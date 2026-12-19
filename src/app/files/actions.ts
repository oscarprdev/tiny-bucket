"use server";

import { refresh } from "next/cache";
import { isSignedIn } from "@/lib/auth/session";
import { getBucket } from "@/lib/bucket/client";
import { describeError } from "@/lib/bucket/errors";
import { baseName, isSafePath, parentFolder, toFolderPath, validateName } from "@/lib/bucket/paths";

export type ActionResult = { ok: true } | { ok: false; error: string };

/*
 * Server Actions are public endpoints: each one checks the session and every
 * argument, even though the UI only sends well-formed values. Paths ending in
 * "/" are folders.
 */

export async function createFolder(parent: string, name: string): Promise<ActionResult> {
  if (!(await isSignedIn())) return signedOut;
  if (!isString(parent, name)) return invalidRequest;
  const nameError = validateName(name);
  if (nameError) return { ok: false, error: nameError };

  const folder = `${toFolderPath(parent)}${name.trim()}/`;
  if (!isSafePath(folder)) return invalidRequest;
  return run(() => getBucket().createFolder(folder));
}

export async function renameItem(path: string, name: string): Promise<ActionResult> {
  if (!(await isSignedIn())) return signedOut;
  if (!isString(path, name) || !path) return invalidRequest;
  const nameError = validateName(name);
  if (nameError) return { ok: false, error: nameError };

  const isFolder = path.endsWith("/");
  const to = `${parentFolder(path)}${name.trim()}${isFolder ? "/" : ""}`;
  if (!isSafePath(path) || !isSafePath(to)) return invalidRequest;
  if (to === path) return { ok: true };
  return run(() => getBucket().move({ from: path, to }));
}

export async function moveItem(path: string, destination: string): Promise<ActionResult> {
  if (!(await isSignedIn())) return signedOut;
  if (!isString(path, destination) || !path) return invalidRequest;

  const isFolder = path.endsWith("/");
  const folder = toFolderPath(destination);
  if (!isSafePath(path) || !isSafePath(folder)) {
    return { ok: false, error: "That folder path isn't valid. Use names separated by “/”." };
  }
  if (folder === parentFolder(path)) return { ok: false, error: "It's already in that folder." };
  if (isFolder && folder.startsWith(path)) return { ok: false, error: "A folder can't be moved inside itself." };

  const to = `${folder}${baseName(path)}${isFolder ? "/" : ""}`;
  return run(() => getBucket().move({ from: path, to }));
}

export async function deleteItem(path: string): Promise<ActionResult> {
  if (!(await isSignedIn())) return signedOut;
  if (!isString(path) || !path || !isSafePath(path)) return invalidRequest;
  const bucket = getBucket();
  return run(() => (path.endsWith("/") ? bucket.deleteFolder(path) : bucket.deleteFile(path)));
}

const invalidRequest: ActionResult = { ok: false, error: "That request isn't valid. Refresh and try again." };
const signedOut: ActionResult = { ok: false, error: "You've been signed out. Refresh the page to sign in again." };

function isString(...values: unknown[]): boolean {
  return values.every((value) => typeof value === "string");
}

async function run(task: () => Promise<unknown>): Promise<ActionResult> {
  try {
    await task();
  } catch (error) {
    return { ok: false, error: describeError(error) };
  }
  refresh();
  return { ok: true };
}
