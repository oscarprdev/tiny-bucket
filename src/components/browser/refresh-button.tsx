"use client";

import { RefreshIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useRouter } from "next/navigation";
import { useEffect, useTransition } from "react";

import { IconButton } from "@/components/icon-button";
import { Spinner } from "@/components/ui/spinner";

/**
 * Lists the folder again from the bucket, so files added outside the app (the
 * R2 dashboard, other services) show up. It also refreshes when you come back
 * to the tab.
 */
export function RefreshButton() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") startTransition(() => router.refresh());
    };
    document.addEventListener("visibilitychange", refreshWhenVisible);
    return () => document.removeEventListener("visibilitychange", refreshWhenVisible);
  }, [router]);

  return (
    <IconButton
      variant="ghost"
      label="Refresh"
      disabled={pending}
      onClick={() => startTransition(() => router.refresh())}
    >
      {pending ? <Spinner /> : <HugeiconsIcon icon={RefreshIcon} strokeWidth={2} />}
    </IconButton>
  );
}
