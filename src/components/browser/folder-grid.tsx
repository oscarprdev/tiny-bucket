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
            <ItemActions item={{ type: "folder", folder }} triggerClassName="top-1/2 right-1.5 -translate-y-1/2">
              <Link
                href={folderHref(folder.path)}
                className="flex items-center gap-3 rounded-2xl bg-muted/60 py-3 pr-12 pl-4 text-sm font-medium transition-colors outline-none hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50"
              >
                <HugeiconsIcon
                  icon={Folder01Icon}
                  strokeWidth={1.5}
                  className="size-5 shrink-0 text-muted-foreground"
                  aria-hidden
                />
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
