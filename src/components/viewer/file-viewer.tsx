"use client";

import {
  ArrowLeft01Icon,
  ArrowRight01Icon,
  Cancel01Icon,
  Download04Icon,
  Link01Icon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useRef } from "react";

import { IconButton } from "@/components/icon-button";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { fileUrl } from "@/lib/bucket/paths";
import type { BucketFile } from "@/lib/bucket/types";
import { copyLink } from "@/lib/clipboard";
import { formatBytes, formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

import { FilePreview } from "./file-preview";

type FileViewerProps = {
  files: BucketFile[];
  /** Index of the open file, or null when the viewer is closed. */
  index: number | null;
  onIndexChange: (index: number | null) => void;
};

/** Full-size preview of a file. Arrow keys step through the folder's files. */
export function FileViewer({ files, index, onIndexChange }: FileViewerProps) {
  const popup = useRef<HTMLDivElement>(null);
  const file = index === null ? undefined : files[index];
  const hasPrevious = index !== null && index > 0;
  const hasNext = index !== null && index < files.length - 1;

  function step(delta: -1 | 1) {
    if (index === null) return;
    const next = index + delta;
    if (next >= 0 && next < files.length) onIndexChange(next);
  }

  return (
    <Dialog open={file !== undefined} onOpenChange={(open) => !open && onIndexChange(null)}>
      {/* Focus the popup itself: a focused icon button would open its tooltip, which takes the first Escape. */}
      <DialogContent
        ref={popup}
        initialFocus={popup}
        showCloseButton={false}
        className="gap-0 overflow-hidden p-0 sm:max-w-5xl"
        onKeyDown={(event) => {
          const target = event.target as HTMLElement;
          if (target.closest("video, audio, input, textarea")) return;
          if (event.key === "ArrowLeft") step(-1);
          if (event.key === "ArrowRight") step(1);
        }}
      >
        {file && (
          <>
            {/* The stage gives up height on short screens so the footer and Download stay on screen. */}
            <div className="group/preview relative grid h-[min(70dvh,48rem,calc(100dvh-13rem))] place-items-center bg-muted">
              <FilePreview file={file} />
              {hasPrevious && (
                <StepButton side="left" label="Previous file" onClick={() => step(-1)} icon={ArrowLeft01Icon} />
              )}
              {hasNext && <StepButton side="right" label="Next file" onClick={() => step(1)} icon={ArrowRight01Icon} />}
              {/* A filled surface keeps Close visible over any image. */}
              <DialogClose
                render={
                  <IconButton
                    variant="secondary"
                    size="icon-sm"
                    label="Close"
                    className="absolute top-4 right-4 shadow-sm"
                  />
                }
              >
                <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} />
              </DialogClose>
            </div>
            <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
              <div className="flex min-w-0 flex-col gap-1">
                <DialogTitle className="leading-snug wrap-anywhere">{file.name}</DialogTitle>
                <DialogDescription className="wrap-anywhere tabular-nums">
                  {formatBytes(file.size)} · {file.contentType} · {formatDateTime(file.lastModified)}
                </DialogDescription>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {file.publicUrl && <CopyLinkButton url={file.publicUrl} />}
                <Button
                  variant="secondary"
                  onClick={() => window.location.assign(fileUrl(file.key, { download: true }))}
                >
                  <HugeiconsIcon icon={Download04Icon} strokeWidth={2} data-icon="inline-start" />
                  Download
                </Button>
              </div>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function CopyLinkButton({ url }: { url: string }) {
  return (
    <IconButton variant="ghost" label="Copy public link" onClick={() => copyLink(url)}>
      <HugeiconsIcon icon={Link01Icon} strokeWidth={2} />
    </IconButton>
  );
}

function StepButton({
  side,
  label,
  icon,
  onClick,
}: {
  side: "left" | "right";
  label: string;
  icon: typeof ArrowLeft01Icon;
  onClick: () => void;
}) {
  return (
    <IconButton
      variant="secondary"
      label={label}
      onClick={onClick}
      className={cn(
        "absolute top-1/2 -translate-y-1/2 opacity-0 shadow-sm transition-opacity group-hover/preview:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100",
        side === "left" ? "left-4" : "right-4",
      )}
    >
      <HugeiconsIcon icon={icon} strokeWidth={2} />
    </IconButton>
  );
}
