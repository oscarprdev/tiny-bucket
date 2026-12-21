"use client";

import Image from "next/image";
import { useEffect, useState } from "react";

import { FileIcon } from "@/components/browser/file-icon";
import { Spinner } from "@/components/ui/spinner";
import { fileUrl } from "@/lib/bucket/paths";
import type { BucketFile } from "@/lib/bucket/types";
import { fileKind, formatBytes } from "@/lib/format";

/** Bytes of a text file shown in the viewer. */
const TEXT_PREVIEW_BYTES = 256 * 1024;

/** Renders the best in-browser preview for a file's type. */
export function FilePreview({ file }: { file: BucketFile }) {
  const kind = fileKind(file.contentType, file.name);
  const src = fileUrl(file.key, { version: file.etag.replaceAll('"', "") });

  switch (kind) {
    case "image":
      return (
        <div className="relative size-full">
          <Image src={src} alt={file.name} fill unoptimized sizes="100vw" className="object-contain" />
        </div>
      );
    case "video":
      return <video key={src} src={src} controls preload="metadata" className="max-h-full max-w-full" />;
    case "audio":
      return <audio key={src} src={src} controls preload="metadata" className="w-full max-w-md" />;
    case "pdf":
      // Browsers refuse to render PDFs in a sandboxed frame. The file response
      // sets its own CSP, and the PDF viewer can't run scripts on this origin.
      // oxlint-disable-next-line react/iframe-missing-sandbox
      return <iframe key={src} src={src} title={file.name} className="size-full bg-background" />;
    case "text":
      return <TextPreview key={src} src={src} size={file.size} />;
    default:
      return (
        <div className="flex flex-col items-center gap-3 text-center text-muted-foreground">
          <FileIcon kind={kind} className="size-10" />
          <p className="text-sm text-pretty">There’s no preview for this type of file. Download it to open it.</p>
        </div>
      );
  }
}

type TextState = { status: "loading" } | { status: "ready"; text: string } | { status: "error" };

function TextPreview({ src, size }: { src: string; size: number }) {
  const [state, setState] = useState<TextState>({ status: "loading" });

  useEffect(() => {
    const controller = new AbortController();
    fetch(src, { headers: { Range: `bytes=0-${TEXT_PREVIEW_BYTES - 1}` }, signal: controller.signal })
      .then((response) => (response.ok ? response.text() : Promise.reject(new Error(response.statusText))))
      .then((text) => setState({ status: "ready", text }))
      .catch(() => {
        if (!controller.signal.aborted) setState({ status: "error" });
      });
    return () => controller.abort();
  }, [src]);

  if (state.status === "loading") return <Spinner className="size-5 text-muted-foreground" />;
  if (state.status === "error") {
    return <p className="text-sm text-muted-foreground">This file couldn’t be loaded. Try downloading it.</p>;
  }

  return (
    <div className="flex size-full flex-col overflow-auto overscroll-contain">
      <pre className="flex-1 p-6 font-mono text-[0.8125rem] leading-relaxed break-words whitespace-pre-wrap">
        {state.text}
      </pre>
      {size > TEXT_PREVIEW_BYTES && (
        <p className="px-6 pb-6 text-xs text-muted-foreground">
          Showing the first {formatBytes(TEXT_PREVIEW_BYTES)} of {formatBytes(size)}.
        </p>
      )}
    </div>
  );
}
