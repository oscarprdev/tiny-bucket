"use client";

import {
  Delete02Icon,
  Download04Icon,
  FolderMoveToIcon,
  Link01Icon,
  MoreHorizontalIcon,
  PencilEdit01Icon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useState, type ReactNode } from "react";

import { renameItem } from "@/app/files/actions";
import { IconButton } from "@/components/icon-button";
import { ContextMenu, ContextMenuContent, ContextMenuTrigger } from "@/components/ui/context-menu";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { baseName, fileUrl, validateName } from "@/lib/bucket/paths";
import type { BucketFile, BucketFolder } from "@/lib/bucket/types";
import { copyLink } from "@/lib/clipboard";
import { cn } from "@/lib/utils";

import { DeleteDialog } from "./delete-dialog";
import { MoveDialog } from "./move-dialog";
import { PromptDialog } from "./prompt-dialog";

export type BrowserItem = { type: "file"; file: BucketFile } | { type: "folder"; folder: BucketFolder };

type DialogName = "rename" | "move" | "delete";

type ItemActionsProps = {
  item: BrowserItem;
  children: ReactNode;
  className?: string;
  /** Positions the "more" button over the tile. */
  triggerClassName?: string;
};

/**
 * Wraps a tile with its actions: a right-click menu, a "more" button that
 * shows on hover or focus, and the dialogs those menus open.
 */
export function ItemActions({ item, children, className, triggerClassName }: ItemActionsProps) {
  const [dialog, setDialog] = useState<DialogName | null>(null);
  const path = item.type === "file" ? item.file.key : item.folder.path;
  const name = baseName(path);
  const closeDialog = (open: boolean) => !open && setDialog(null);

  const menuItems = <ItemMenuItems item={item} onSelect={setDialog} />;

  return (
    <>
      <ContextMenu>
        <ContextMenuTrigger className={cn("group/item relative", className)}>
          {children}
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <IconButton
                  variant="secondary"
                  size="icon-sm"
                  label={`Actions for ${name}`}
                  tooltip="Actions"
                  className={cn(
                    "absolute opacity-0 transition-opacity group-hover/item:opacity-100 focus-visible:opacity-100 data-popup-open:opacity-100 pointer-coarse:opacity-100",
                    triggerClassName,
                  )}
                />
              }
            >
              <HugeiconsIcon icon={MoreHorizontalIcon} strokeWidth={2} />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">{menuItems}</DropdownMenuContent>
          </DropdownMenu>
        </ContextMenuTrigger>
        <ContextMenuContent>{menuItems}</ContextMenuContent>
      </ContextMenu>

      <PromptDialog
        open={dialog === "rename"}
        onOpenChange={closeDialog}
        title={item.type === "file" ? "Rename file" : "Rename folder"}
        label="Name"
        defaultValue={name}
        submitLabel="Rename"
        selectStem={item.type === "file"}
        validate={validateName}
        onSubmit={(value) => renameItem(path, value)}
      />
      <MoveDialog path={path} open={dialog === "move"} onOpenChange={closeDialog} />
      <DeleteDialog path={path} open={dialog === "delete"} onOpenChange={closeDialog} />
    </>
  );
}

function ItemMenuItems({ item, onSelect }: { item: BrowserItem; onSelect: (dialog: DialogName) => void }) {
  return (
    <>
      {item.type === "file" && <FileMenuItems file={item.file} />}
      <DropdownMenuItem onClick={() => onSelect("rename")}>
        <HugeiconsIcon icon={PencilEdit01Icon} strokeWidth={2} />
        Rename
      </DropdownMenuItem>
      <DropdownMenuItem onClick={() => onSelect("move")}>
        <HugeiconsIcon icon={FolderMoveToIcon} strokeWidth={2} />
        Move
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem variant="destructive" onClick={() => onSelect("delete")}>
        <HugeiconsIcon icon={Delete02Icon} strokeWidth={2} />
        Delete
      </DropdownMenuItem>
    </>
  );
}

function FileMenuItems({ file }: { file: BucketFile }) {
  const { publicUrl } = file;
  return (
    <>
      <DropdownMenuItem onClick={() => window.location.assign(fileUrl(file.key, { download: true }))}>
        <HugeiconsIcon icon={Download04Icon} strokeWidth={2} />
        Download
      </DropdownMenuItem>
      {publicUrl && (
        <DropdownMenuItem onClick={() => copyLink(publicUrl)}>
          <HugeiconsIcon icon={Link01Icon} strokeWidth={2} />
          Copy public link
        </DropdownMenuItem>
      )}
      <DropdownMenuSeparator />
    </>
  );
}
