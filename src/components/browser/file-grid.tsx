"use client";

import { useState } from "react";

import { FileViewer } from "@/components/viewer/file-viewer";
import { fileUrl } from "@/lib/bucket/paths";
import type { BucketFile } from "@/lib/bucket/types";
import { formatBytes, formatDate } from "@/lib/format";

import { FileThumbnail, type GridFile } from "./file-thumbnail";
import { ItemActions } from "./item-actions";

export function FileGrid({ files }: { files: GridFile[] }) {
  const [openIndex, setOpenIndex] = useState<number | null>(null);

  return (
    <section aria-label="Files">
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(10.5rem,1fr))] gap-x-4 gap-y-7">
        {files.map((file, index) => (
          <li key={file.key}>
            <ItemActions item={{ type: "file", file }} triggerClassName="top-2 right-2">
              <a
                href={fileUrl(file.key)}
                target="_blank"
                rel="noreferrer"
                onClick={(event) => {
                  // Keep Cmd/Ctrl-click and middle-click opening the raw file in a new tab.
                  if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
                  event.preventDefault();
                  setOpenIndex(index);
                }}
                className="group flex flex-col gap-2.5 rounded-2xl outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
              >
                <FileThumbnail file={file} className="transition-opacity group-hover:opacity-90" />
                <FileCaption file={file} />
              </a>
            </ItemActions>
          </li>
        ))}
      </ul>
      <FileViewer
        files={files}
        index={openIndex !== null && openIndex < files.length ? openIndex : null}
        onIndexChange={setOpenIndex}
      />
    </section>
  );
}

function FileCaption({ file }: { file: BucketFile }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5 px-1">
      <span className="truncate text-sm font-medium" title={file.name}>
        {file.name}
      </span>
      <span className="text-xs text-muted-foreground tabular-nums">
        {formatBytes(file.size)} · {formatDate(file.lastModified)}
      </span>
    </div>
  );
}
