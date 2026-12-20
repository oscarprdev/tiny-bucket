"use client";

import { useRouter } from "next/navigation";
import { createContext, use, useEffect, useRef, useState, type ReactNode } from "react";

import { joinPath } from "@/lib/bucket/paths";
import { fileTooLargeMessage } from "@/lib/bucket/quota";
import { uploadFile } from "@/lib/upload";

import { UploadTray } from "./upload-tray";

/** Files uploaded at the same time. */
const CONCURRENCY = 3;

/** "rejected" files were never sent: they can't be uploaded, so there is nothing to retry. */
export type UploadStatus = "queued" | "uploading" | "done" | "failed" | "conflict" | "rejected";

export type UploadItem = {
  id: string;
  key: string;
  name: string;
  size: number;
  loaded: number;
  status: UploadStatus;
  error?: string;
};

type UploadContextValue = {
  /** Queues files for upload into a folder ("" for the root). Files over `maxFileBytes` are turned down right away. */
  upload: (files: File[], folder: string, options?: { maxFileBytes?: number | null }) => void;
};

const UploadContext = createContext<UploadContextValue | null>(null);

export function useUploads(): UploadContextValue {
  const context = use(UploadContext);
  if (!context) throw new Error("useUploads must be used inside <UploadProvider>");
  return context;
}

/**
 * Owns the upload queue. It lives in the /files layout so uploads keep going,
 * and stay visible, while you move between folders.
 */
export function UploadProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [items, setItems] = useState<UploadItem[]>([]);
  const files = useRef(new Map<string, { file: File; key: string; overwrite: boolean }>());
  const queue = useRef<string[]>([]);
  const active = useRef(0);

  const busy = items.some((item) => item.status === "queued" || item.status === "uploading");

  useEffect(() => {
    if (!busy) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [busy]);

  function update(id: string, patch: Partial<UploadItem>) {
    setItems((current) => current.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  }

  async function run(id: string) {
    const entry = files.current.get(id);
    if (!entry) return;
    update(id, { status: "uploading", loaded: 0, error: undefined });
    const result = await uploadFile(entry.key, entry.file, {
      overwrite: entry.overwrite,
      onProgress: (loaded) => update(id, { loaded }),
    });
    if (result.ok) {
      files.current.delete(id);
      update(id, { status: "done", loaded: entry.file.size });
    } else {
      update(id, { status: result.conflict ? "conflict" : "failed", error: result.message });
    }
  }

  function pump() {
    while (active.current < CONCURRENCY && queue.current.length > 0) {
      const id = queue.current.shift()!;
      active.current += 1;
      void run(id).finally(() => {
        active.current -= 1;
        if (active.current === 0 && queue.current.length === 0) router.refresh();
        pump();
      });
    }
  }

  function enqueue(id: string) {
    queue.current.push(id);
    pump();
  }

  function upload(selected: File[], folder: string, { maxFileBytes }: { maxFileBytes?: number | null } = {}) {
    const added = selected.map((file): UploadItem => {
      const id = crypto.randomUUID();
      const key = joinPath(folder, file.name);
      const item = { id, key, name: file.name, size: file.size, loaded: 0 };
      if (maxFileBytes != null && file.size > maxFileBytes) {
        return { ...item, status: "rejected", error: fileTooLargeMessage(file.size, { maxBytes: maxFileBytes }) };
      }
      files.current.set(id, { file, key, overwrite: false });
      return { ...item, status: "queued" };
    });
    setItems((current) => [...current, ...added]);
    for (const item of added) if (item.status === "queued") enqueue(item.id);
  }

  function replace(id: string) {
    const entry = files.current.get(id);
    if (!entry) return;
    entry.overwrite = true;
    update(id, { status: "queued", error: undefined });
    enqueue(id);
  }

  function retry(id: string) {
    update(id, { status: "queued", error: undefined });
    enqueue(id);
  }

  /** Clears finished, failed and conflicting rows. Uploads in progress stay. */
  function dismiss() {
    for (const item of items) if (!inProgress(item)) files.current.delete(item.id);
    setItems((current) => current.filter(inProgress));
  }

  return (
    <UploadContext value={{ upload }}>
      {children}
      <UploadTray items={items} onReplace={replace} onRetry={retry} onDismiss={dismiss} />
    </UploadContext>
  );
}

function inProgress(item: UploadItem): boolean {
  return item.status === "queued" || item.status === "uploading";
}
