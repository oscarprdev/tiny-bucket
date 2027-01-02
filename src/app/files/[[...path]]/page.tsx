import { Alert02Icon, FolderOpenIcon, LockIcon, RefreshIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { FileGrid } from "@/components/browser/file-grid";
import type { GridFile } from "@/components/browser/file-thumbnail";
import { FolderGrid } from "@/components/browser/folder-grid";
import { FolderHeader } from "@/components/browser/folder-header";
import { FolderMessage } from "@/components/browser/folder-message";
import { FolderSkeleton } from "@/components/browser/folder-skeleton";
import { NewFolderButton } from "@/components/browser/new-folder-button";
import { RefreshButton } from "@/components/browser/refresh-button";
import { buttonVariants } from "@/components/ui/button";
import { UploadButton } from "@/components/uploads/upload-button";
import { UploadDropZone } from "@/components/uploads/upload-drop-zone";
import { AuthUnavailableError } from "@/lib/auth/manager";
import { createFileToken } from "@/lib/auth/token";
import { describeError } from "@/lib/bucket/errors";
import { fileUrl, folderFromSegments, folderHref, isSafePath } from "@/lib/bucket/paths";
import type { BucketScope } from "@/lib/bucket/scope";
import type { BucketFile, Listing } from "@/lib/bucket/types";
import { requireWorkspace, type Workspace } from "@/lib/bucket/workspace";
import { fileKind, formatBytes, pluralize } from "@/lib/format";

export const metadata: Metadata = { title: "Files" };

/** Pages of 1,000 items fetched per folder before showing a notice. */
const MAX_PAGES = 10;

export default function FolderPage({ params }: PageProps<"/files/[[...path]]">) {
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-5 pt-8 pb-16 sm:px-10 sm:pt-12">
      <Suspense fallback={<FolderSkeleton />}>
        <FolderView params={params} />
      </Suspense>
    </main>
  );
}

async function FolderView({ params }: Pick<PageProps<"/files/[[...path]]">, "params">) {
  let workspace: Workspace | "refused";
  try {
    workspace = await requireWorkspace();
  } catch (error) {
    // Anything else, including the redirect to /login, carries on.
    if (!(error instanceof AuthUnavailableError)) throw error;
    const requested = folderFromSegments((await params).path);
    return (
      <FolderMessage
        icon={Alert02Icon}
        tone="error"
        title="Can't open your files"
        description={describeError(error)}
        action={<RetryLink folder={requested !== null && isSafePath(requested) ? requested : ""} />}
      />
    );
  }
  // Shown here instead of redirecting: the login page sends signed-in visitors back to /files.
  if (workspace === "refused") {
    return (
      <FolderMessage
        icon={LockIcon}
        tone="error"
        title="No access to this bucket"
        description="Only its owner can open it. Sign out to use another account."
      />
    );
  }
  const { path } = await params;
  const folder = folderFromSegments(path);
  if (folder === null || !isSafePath(folder)) notFound();

  let listing: Listing;
  try {
    listing = await listFolder(workspace, folder);
  } catch (error) {
    return (
      <div className="flex flex-col gap-10">
        <FolderHeader folder={folder} />
        <FolderMessage
          icon={Alert02Icon}
          tone="error"
          title="Can't open this folder"
          description={describeError(error)}
          action={<RetryLink folder={folder} />}
        />
      </div>
    );
  }

  const { folders, files } = listing;
  const { maxFileBytes } = workspace.quota;
  const totalBytes = files.reduce((sum, file) => sum + file.size, 0);
  const summary = [
    folders.length > 0 && pluralize(folders.length, "folder"),
    files.length > 0 && `${pluralize(files.length, "file")} · ${formatBytes(totalBytes)}`,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className="flex flex-col gap-10">
      <UploadDropZone folder={folder} maxFileBytes={maxFileBytes} />
      <FolderHeader
        folder={folder}
        summary={summary || null}
        actions={
          <>
            <RefreshButton />
            <NewFolderButton parent={folder} />
            <UploadButton folder={folder} maxFileBytes={maxFileBytes} />
          </>
        }
      />
      {folders.length === 0 && files.length === 0 ? (
        <FolderMessage
          icon={FolderOpenIcon}
          title="This folder is empty"
          description="Drop files anywhere, or choose them."
          action={<UploadButton folder={folder} variant="secondary" label="Choose files" maxFileBytes={maxFileBytes} />}
        />
      ) : (
        <div className="flex flex-col gap-12">
          {folders.length > 0 && <FolderGrid folders={folders} />}
          {files.length > 0 && <FileGrid files={files.map((file) => withThumbnail(file, workspace.scope))} />}
          {listing.nextCursor && (
            <p className="text-center text-sm text-muted-foreground">
              Showing the first {(MAX_PAGES * 1000).toLocaleString("en")} items.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

/** Loads the folder again. */
function RetryLink({ folder }: { folder: string }) {
  return (
    <Link href={folderHref(folder)} prefetch={false} className={buttonVariants({ variant: "secondary" })}>
      <HugeiconsIcon icon={RefreshIcon} strokeWidth={2} data-icon="inline-start" />
      Try again
    </Link>
  );
}

/** Adds a signed thumbnail URL to images so the image optimizer can fetch them. */
function withThumbnail(file: BucketFile, scope: BucketScope): GridFile {
  if (fileKind(file.contentType, file.name) !== "image") return { ...file, thumbnailUrl: null };
  const thumbnailUrl = fileUrl(file.key, {
    version: file.etag.replaceAll('"', ""),
    token: createFileToken(file.key, scope),
  });
  return { ...file, thumbnailUrl };
}

/** Lists a folder, following cursors so most folders show in full. */
async function listFolder({ bucket }: Workspace, folder: string): Promise<Listing> {
  const listing = await bucket.list(folder);
  let cursor = listing.nextCursor;
  for (let page = 1; cursor && page < MAX_PAGES; page += 1) {
    const next = await bucket.list(folder, { cursor });
    listing.folders.push(...next.folders);
    listing.files.push(...next.files);
    cursor = next.nextCursor;
  }
  return { ...listing, nextCursor: cursor };
}
