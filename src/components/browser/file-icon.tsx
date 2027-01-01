import {
  File01Icon,
  Image01Icon,
  MusicNote01Icon,
  Pdf01Icon,
  SourceCodeIcon,
  Video01Icon,
  Zip01Icon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";

import type { FileKind } from "@/lib/format";
import { cn } from "@/lib/utils";

const icons: Record<FileKind, IconSvgElement> = {
  image: Image01Icon,
  video: Video01Icon,
  audio: MusicNote01Icon,
  pdf: Pdf01Icon,
  text: SourceCodeIcon,
  archive: Zip01Icon,
  other: File01Icon,
};

/** A fill per kind, so files can be told apart at a glance. The icon says the same, for those who can't. */
const tones: Record<FileKind, string> = {
  image: "bg-info text-info-foreground",
  video: "bg-accent text-accent-foreground",
  audio: "bg-highlight text-highlight-foreground",
  pdf: "bg-destructive-muted text-destructive-muted-foreground",
  text: "bg-info-muted text-info-muted-foreground",
  archive: "bg-success-muted text-success-muted-foreground",
  other: "bg-secondary text-secondary-foreground",
};

export function FileIcon({ kind, className }: { kind: FileKind; className?: string }) {
  return (
    <span className={cn("grid size-12 shrink-0 place-items-center rounded-2xl", tones[kind], className)} aria-hidden>
      <HugeiconsIcon icon={icons[kind]} strokeWidth={1.5} className="size-1/2" />
    </span>
  );
}
