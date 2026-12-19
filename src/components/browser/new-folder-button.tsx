"use client";

import { useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { FolderAddIcon } from "@hugeicons/core-free-icons";
import { Button } from "@/components/ui/button";
import { createFolder } from "@/app/files/actions";
import { folderName, validateName } from "@/lib/bucket/paths";
import { PromptDialog } from "./prompt-dialog";

/** Creates an empty folder inside `parent`. */
export function NewFolderButton({ parent }: { parent: string }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button variant="ghost" onClick={() => setOpen(true)}>
        <HugeiconsIcon icon={FolderAddIcon} strokeWidth={2} data-icon="inline-start" />
        New folder
      </Button>
      <PromptDialog
        open={open}
        onOpenChange={setOpen}
        title="New folder"
        description={`It will be created in ${folderName(parent)}.`}
        label="Folder name"
        placeholder="Folder name"
        submitLabel="Create"
        validate={validateName}
        onSubmit={(name) => createFolder(parent, name)}
      />
    </>
  );
}
