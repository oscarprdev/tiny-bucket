"use client";

import { Upload04Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useRef } from "react";

import { Button } from "@/components/ui/button";

import { useUploads } from "./upload-provider";

type UploadButtonProps = {
  folder: string;
  variant?: "default" | "secondary";
  label?: string;
  /** The biggest file the account may upload, when it has a limit. */
  maxFileBytes?: number | null;
};

/** Opens the file picker and uploads the chosen files into `folder`. */
export function UploadButton({ folder, variant = "default", label = "Upload", maxFileBytes }: UploadButtonProps) {
  const { upload } = useUploads();
  const input = useRef<HTMLInputElement>(null);

  return (
    <>
      <Button variant={variant} onClick={() => input.current?.click()}>
        <HugeiconsIcon icon={Upload04Icon} strokeWidth={2} data-icon="inline-start" />
        {label}
      </Button>
      <input
        ref={input}
        type="file"
        multiple
        hidden
        tabIndex={-1}
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          event.target.value = "";
          if (files.length) upload(files, folder, { maxFileBytes });
        }}
      />
    </>
  );
}
