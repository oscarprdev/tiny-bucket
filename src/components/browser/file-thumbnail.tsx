import Image from "next/image";

import type { BucketFile } from "@/lib/bucket/types";
import { extensionLabel, fileKind } from "@/lib/format";
import { cn } from "@/lib/utils";

import { FileIcon } from "./file-icon";

/** A file as shown in the grid. */
export type GridFile = BucketFile & {
  /** Signed, versioned URL for image thumbnails; null for other files. */
  thumbnailUrl: string | null;
};

/** Formats the optimizer can't resize; they are shown as they are. */
const unoptimizedTypes = new Set(["image/svg+xml", "image/gif", "image/x-icon", "image/vnd.microsoft.icon"]);

export function FileThumbnail({ file, className }: { file: GridFile; className?: string }) {
  const kind = fileKind(file.contentType, file.name);

  return (
    <div
      className={cn(
        "relative grid aspect-square place-items-center overflow-hidden rounded-2xl bg-muted",
        // A faint inset edge keeps light images from bleeding into the page.
        file.thumbnailUrl && "outline -outline-offset-1 outline-black/10 dark:outline-white/10",
        className,
      )}
    >
      {file.thumbnailUrl ? (
        <Image
          src={file.thumbnailUrl}
          alt=""
          fill
          sizes="(max-width: 640px) 50vw, (max-width: 1024px) 25vw, 220px"
          unoptimized={unoptimizedTypes.has(file.contentType)}
          className="object-cover"
        />
      ) : (
        <div className="flex flex-col items-center gap-2 text-muted-foreground">
          <FileIcon kind={kind} className="size-8" />
          <span className="font-mono text-[0.6875rem] font-medium">{extensionLabel(file.name)}</span>
        </div>
      )}
    </div>
  );
}
