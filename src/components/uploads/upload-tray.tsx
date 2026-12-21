"use client";

import { Cancel01Icon, CheckmarkCircle02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";

import { Button } from "@/components/ui/button";
import { formatBytes, pluralize } from "@/lib/format";

import type { UploadItem } from "./upload-provider";

type UploadTrayProps = {
  items: UploadItem[];
  onReplace: (id: string) => void;
  onRetry: (id: string) => void;
  onDismiss: () => void;
};

/** Floating summary of the upload queue, bottom right. */
export function UploadTray({ items, onReplace, onRetry, onDismiss }: UploadTrayProps) {
  if (items.length === 0) return null;

  const remaining = items.filter((item) => item.status === "queued" || item.status === "uploading").length;
  const needAttention = items.filter(
    (item) => item.status === "failed" || item.status === "conflict" || item.status === "rejected",
  ).length;
  const uploaded = items.filter((item) => item.status === "done").length;
  const busy = remaining > 0;

  let title = `Uploading ${pluralize(remaining, "file")}`;
  if (!busy && needAttention > 0) {
    title = needAttention === 1 ? "1 upload needs attention" : `${pluralize(needAttention, "upload")} need attention`;
  } else if (!busy) {
    title = `${pluralize(uploaded, "file")} uploaded`;
  }

  return (
    <section
      aria-label="Uploads"
      className="fixed right-[max(1rem,env(safe-area-inset-right))] bottom-[max(1rem,env(safe-area-inset-bottom))] z-40 flex w-[min(22rem,calc(100vw-2rem))] flex-col gap-1 rounded-3xl bg-popover p-2 text-popover-foreground shadow-xl ring-1 ring-foreground/5"
    >
      <header className="flex items-center justify-between gap-2 py-1 pr-1 pl-3">
        <h2 className="text-sm font-medium tabular-nums" aria-live="polite">
          {title}
        </h2>
        {!busy && (
          <Button variant="ghost" size="icon-sm" onClick={onDismiss} aria-label="Close uploads">
            <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} />
          </Button>
        )}
      </header>
      <ul className="flex max-h-72 flex-col overflow-y-auto overscroll-contain">
        {items.map((item) => (
          <li key={item.id} className="flex flex-col gap-2 rounded-2xl px-3 py-2.5">
            <div className="flex items-center justify-between gap-3 text-sm">
              <span className="truncate" title={item.key}>
                {item.name}
              </span>
              <UploadState item={item} onReplace={onReplace} onRetry={onRetry} />
            </div>
            {item.status === "uploading" && <ProgressLine value={item.size ? item.loaded / item.size : 1} />}
            {(item.status === "failed" || item.status === "conflict" || item.status === "rejected") && (
              <p className="text-xs text-pretty text-destructive">{item.error}</p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function UploadState({
  item,
  onReplace,
  onRetry,
}: {
  item: UploadItem;
  onReplace: (id: string) => void;
  onRetry: (id: string) => void;
}) {
  switch (item.status) {
    case "queued":
      return <span className="shrink-0 text-xs text-muted-foreground">Waiting</span>;
    case "uploading":
      return (
        <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
          {formatBytes(item.loaded)} of {formatBytes(item.size)}
        </span>
      );
    case "done":
      return (
        <HugeiconsIcon
          icon={CheckmarkCircle02Icon}
          strokeWidth={2}
          className="size-4 shrink-0 text-muted-foreground"
          role="img"
          aria-label="Uploaded"
        />
      );
    case "conflict":
      return (
        <Button variant="secondary" size="xs" onClick={() => onReplace(item.id)}>
          Replace
        </Button>
      );
    case "failed":
      return (
        <Button variant="secondary" size="xs" onClick={() => onRetry(item.id)}>
          Retry
        </Button>
      );
    case "rejected":
      return <span className="shrink-0 text-xs text-muted-foreground">Not uploaded</span>;
  }
}

function ProgressLine({ value }: { value: number }) {
  const percent = Math.round(Math.min(1, Math.max(0, value)) * 100);
  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      className="h-1 overflow-hidden rounded-full bg-muted"
    >
      <div
        className="h-full origin-left rounded-full bg-foreground/70 transition-transform duration-200 ease-out"
        style={{ transform: `scaleX(${percent / 100})` }}
      />
    </div>
  );
}
