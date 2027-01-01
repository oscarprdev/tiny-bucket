"use client";

import { Alert02Icon, RefreshIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";

import { FolderMessage } from "@/components/browser/folder-message";
import { Button } from "@/components/ui/button";

export default function FilesError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-5 pt-8 pb-16 sm:px-10 sm:pt-12">
      <FolderMessage
        icon={Alert02Icon}
        tone="error"
        title="Can't load this page"
        description="Check your connection and try again."
        action={
          <Button variant="secondary" onClick={() => retry()}>
            <HugeiconsIcon icon={RefreshIcon} strokeWidth={2} data-icon="inline-start" />
            Try again
          </Button>
        }
      />
    </main>
  );
}
