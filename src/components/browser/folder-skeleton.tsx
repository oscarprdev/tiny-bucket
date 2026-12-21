import { Skeleton } from "@/components/ui/skeleton";

/**
 * Mirrors the folder layout while the listing loads. Each text skeleton sits in
 * a box with the real line height, so nothing jumps when the listing arrives.
 */
export function FolderSkeleton() {
  return (
    <div role="status" aria-label="Loading folder" aria-busy="true" className="flex flex-col gap-10">
      <div className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-col gap-2">
          <div className="flex h-9 items-center">
            <Skeleton className="h-7 w-48" />
          </div>
          <div className="flex h-5 items-center">
            <Skeleton className="h-3.5 w-36" />
          </div>
        </div>
        <Skeleton className="h-9 w-64 rounded-4xl" />
      </div>
      <div className="flex flex-col gap-12">
        <div className="grid grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] gap-2">
          {Array.from({ length: 4 }, (_, index) => (
            <Skeleton key={index} className="h-11 rounded-2xl" />
          ))}
        </div>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(10.5rem,1fr))] gap-x-4 gap-y-7">
          {Array.from({ length: 10 }, (_, index) => (
            <div key={index} className="flex flex-col gap-2.5">
              <Skeleton className="aspect-square rounded-2xl" />
              <div className="flex flex-col gap-0.5 px-1">
                <div className="flex h-5 items-center">
                  <Skeleton className="h-3.5 w-3/4" />
                </div>
                <div className="flex h-4 items-center">
                  <Skeleton className="h-3 w-1/2" />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
