import { Folder01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import Link from "next/link";

import { folderHref } from "@/lib/bucket/paths";
import type { BucketFolder } from "@/lib/bucket/types";

import { ItemActions } from "./item-actions";

export function FolderGrid({ folders }: { folders: BucketFolder[] }) {
  return (
    <section aria-label="Folders">
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] gap-2">
        {folders.map((folder) => (
          <li key={folder.path}>
            <ItemActions item={{ type: "folder", folder }} triggerClassName="top-1/2 right-2 -translate-y-1/2">
              <Link
                href={folderHref(folder.path)}
                className="flex items-center gap-3 rounded-2xl bg-muted py-2 pr-12 pl-2 text-sm font-medium focus-ring transition-colors hover:bg-accent-muted"
              >
                <span className="grid size-8 shrink-0 place-items-center rounded-md bg-accent text-accent-foreground">
                  <HugeiconsIcon icon={Folder01Icon} strokeWidth={2} className="size-4" aria-hidden />
                </span>
                <span className="min-w-0 truncate" title={folder.name}>
                  {folder.name}
                </span>
              </Link>
            </ItemActions>
          </li>
        ))}
      </ul>
    </section>
  );
}
