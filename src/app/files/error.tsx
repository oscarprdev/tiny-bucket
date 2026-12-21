"use client";

import { Alert02Icon } from "@hugeicons/core-free-icons";

import { FolderMessage } from "@/components/browser/folder-message";
import { Button } from "@/components/ui/button";

export default function FilesError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-5 pt-8 pb-16 sm:px-10 sm:pt-12">
      <FolderMessage
        icon={Alert02Icon}
        title="Can't load this page"
        description="Check your connection, then try again in a moment."
        action={
          <Button variant="secondary" onClick={() => retry()}>
            Try again
          </Button>
        }
      />
    </main>
  );
}
