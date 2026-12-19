import { Skeleton } from "@/components/ui/skeleton";

/** Mirrors the folder layout while the listing loads. */
export function FolderSkeleton() {
  return (
    <div className="flex flex-col gap-10" aria-busy="true" aria-label="Loading folder">
      <div className="flex flex-col gap-3">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-4 w-36" />
      </div>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] gap-2">
        {Array.from({ length: 4 }, (_, index) => (
          <Skeleton key={index} className="h-11 rounded-2xl" />
        ))}
      </div>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(10.5rem,1fr))] gap-x-4 gap-y-7">
        {Array.from({ length: 10 }, (_, index) => (
          <div key={index} className="flex flex-col gap-2.5">
            <Skeleton className="aspect-square rounded-2xl" />
            <Skeleton className="mx-1 h-4 w-3/4" />
          </div>
        ))}
      </div>
    </div>
  );
}
