"use client";

import { CloudUploadIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { folderName } from "@/lib/bucket/paths";

import { useUploads } from "./upload-provider";

/** Lets you drop files anywhere on the page to upload them into `folder`. */
export function UploadDropZone({ folder, maxFileBytes }: { folder: string; maxFileBytes?: number | null }) {
  const { upload } = useUploads();
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    let depth = 0;
    const carriesFiles = (event: DragEvent) => event.dataTransfer?.types.includes("Files") ?? false;

    function onEnter(event: DragEvent) {
      if (!carriesFiles(event)) return;
      event.preventDefault();
      depth += 1;
      setDragging(true);
    }
    function onOver(event: DragEvent) {
      if (carriesFiles(event)) event.preventDefault();
    }
    function onLeave(event: DragEvent) {
      if (!carriesFiles(event)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0) setDragging(false);
    }
    function onDrop(event: DragEvent) {
      if (!carriesFiles(event) || !event.dataTransfer) return;
      event.preventDefault();
      depth = 0;
      setDragging(false);
      const { files, skippedFolders } = collectFiles(event.dataTransfer);
      if (skippedFolders) toast("Folders can't be dropped yet. Open them and drop the files inside instead.");
      if (files.length) upload(files, folder, { maxFileBytes });
    }

    window.addEventListener("dragenter", onEnter);
    window.addEventListener("dragover", onOver);
    window.addEventListener("dragleave", onLeave);
    window.addEventListener("drop", onDrop);
    return () => {
      window.removeEventListener("dragenter", onEnter);
      window.removeEventListener("dragover", onOver);
      window.removeEventListener("dragleave", onLeave);
      window.removeEventListener("drop", onDrop);
    };
  }, [folder, maxFileBytes, upload]);

  if (!dragging) return null;

  return (
    <div className="pointer-events-none fixed inset-0 z-50 grid place-items-center bg-background/85 p-6">
      <div className="flex flex-col items-center gap-3 text-center">
        <HugeiconsIcon icon={CloudUploadIcon} strokeWidth={1.5} className="size-10 text-muted-foreground" aria-hidden />
        <p className="text-lg font-medium text-balance">Drop to upload to “{folderName(folder)}”</p>
      </div>
    </div>
  );
}

function collectFiles(data: DataTransfer): { files: File[]; skippedFolders: number } {
  const files: File[] = [];
  let skippedFolders = 0;
  for (const item of Array.from(data.items)) {
    if (item.kind !== "file") continue;
    if (item.webkitGetAsEntry()?.isDirectory) {
      skippedFolders += 1;
      continue;
    }
    const file = item.getAsFile();
    if (file) files.push(file);
  }
  return { files, skippedFolders };
}
