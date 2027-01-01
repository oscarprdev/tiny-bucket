import { PaintBucketIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";

import { cn } from "@/lib/utils";

/** The app's logo: a bucket on a lime tile. Decorative, so pair it with the name. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <span
      className={cn("grid size-8 shrink-0 place-items-center rounded-md bg-primary text-primary-foreground", className)}
      aria-hidden
    >
      <HugeiconsIcon icon={PaintBucketIcon} strokeWidth={2} className="size-1/2" />
    </span>
  );
}
