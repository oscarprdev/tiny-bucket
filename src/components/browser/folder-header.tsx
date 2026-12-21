import Link from "next/link";
import { Fragment, type ReactNode } from "react";

import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { ROOT_NAME, folderHref, folderName, folderSegments } from "@/lib/bucket/paths";

type FolderHeaderProps = {
  folder: string;
  /** One quiet line under the title, e.g. "3 folders · 12 files". */
  summary?: ReactNode;
  actions?: ReactNode;
};

/** The current folder's name as the page title, with the path to it above. */
export function FolderHeader({ folder, summary, actions }: FolderHeaderProps) {
  const segments = folderSegments(folder);
  const title = folderName(folder);
  const ancestors = [ROOT_NAME, ...segments.slice(0, -1)];

  return (
    <header className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
      <div className="flex min-w-0 flex-col gap-2">
        {segments.length > 0 && (
          <Breadcrumb>
            <BreadcrumbList>
              {ancestors.map((name, index) => {
                const path = segments.slice(0, index).join("/");
                return (
                  <Fragment key={path}>
                    <BreadcrumbItem>
                      <BreadcrumbLink
                        render={<Link href={folderHref(path)} />}
                        title={name}
                        className="max-w-48 truncate"
                      >
                        {name}
                      </BreadcrumbLink>
                    </BreadcrumbItem>
                    <BreadcrumbSeparator />
                  </Fragment>
                );
              })}
            </BreadcrumbList>
          </Breadcrumb>
        )}
        {/* Wraps instead of truncating: this is where a long folder name is read in full. */}
        <h1 className="text-3xl font-semibold text-balance wrap-anywhere">{title}</h1>
        {summary && <p className="text-sm text-muted-foreground tabular-nums">{summary}</p>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </header>
  );
}
