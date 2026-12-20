import { formatBytes, pluralize } from "@/lib/format";

import { applyChange, measure, type Change, type Snapshot } from "./usage";

/*
 * Limits on what an account can add to its bucket. Strategy pattern: every
 * workspace gets a QuotaPolicy, so the actions and route handlers don't know
 * whether the caller is the owner or the demo account.
 */

export type Guarded<T> = { ok: true; value: T } | { ok: false; error: string };

export interface QuotaPolicy {
  /** The biggest file the account may upload, or null for no limit. Lets the browser refuse early. */
  readonly maxFileBytes: number | null;
  /** Runs `task` when `change` stays within the limits. Otherwise returns a sentence that says why not. */
  guard<T>(change: Change, task: () => Promise<T>): Promise<Guarded<T>>;
}

/** The owner's own bucket has no limits. */
export class UnlimitedQuota implements QuotaPolicy {
  readonly maxFileBytes = null;

  async guard<T>(_change: Change, task: () => Promise<T>): Promise<Guarded<T>> {
    return { ok: true, value: await task() };
  }
}

export type DemoLimits = { maxFiles: number; maxFolders: number; maxBytes: number };

export const DEMO_LIMITS: DemoLimits = { maxFiles: 5, maxFolders: 1, maxBytes: 2 * 1024 * 1024 };

/** The demo account: a few small files, one folder. Checks run one at a time so parallel uploads can't slip past. */
export class DemoQuota implements QuotaPolicy {
  readonly maxFileBytes: number;
  #queue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly limits: DemoLimits,
    private readonly loadSnapshot: () => Promise<Snapshot>,
  ) {
    this.maxFileBytes = limits.maxBytes;
  }

  guard<T>(change: Change, task: () => Promise<T>): Promise<Guarded<T>> {
    const result = this.#queue.then(async (): Promise<Guarded<T>> => {
      const error = demoViolation(this.limits, await this.loadSnapshot(), change);
      if (error) return { ok: false, error };
      return { ok: true, value: await task() };
    });
    this.#queue = result.catch(() => undefined);
    return result;
  }
}

/** The sentence for a file too big for the demo's whole allowance. Also used by the browser. */
export function fileTooLargeMessage(size: number, limits: Pick<DemoLimits, "maxBytes"> = DEMO_LIMITS): string {
  return `That file is ${formatBytes(size)}. Demo accounts can store up to ${formatBytes(limits.maxBytes)} in total.`;
}

/** Returns why `change` isn't allowed, or null. Only limits the change makes worse count, so deleting still works. */
export function demoViolation(limits: DemoLimits, snapshot: Snapshot, change: Change): string | null {
  if (change.type === "upload") {
    if (change.size === null) return "Couldn't read the size of that file. Try uploading it again.";
    if (change.size > limits.maxBytes) return fileTooLargeMessage(change.size, limits);
  }

  const before = measure(snapshot);
  const after = measure(applyChange(snapshot, change));
  const full = !snapshot.complete;

  if (full || (after.files > limits.maxFiles && after.files > before.files)) {
    return `Demo accounts can keep up to ${pluralize(limits.maxFiles, "file")}. Delete one to add another.`;
  }
  if (after.bytes > limits.maxBytes && after.bytes > before.bytes) {
    return `Demo accounts can store up to ${formatBytes(limits.maxBytes)}, and ${formatBytes(before.bytes)} is already used. Delete a file to make room.`;
  }
  if (after.folders > limits.maxFolders && after.folders > before.folders) {
    return `Demo accounts can have ${pluralize(limits.maxFolders, "folder")}. Use the one you have or delete it first.`;
  }
  return null;
}
