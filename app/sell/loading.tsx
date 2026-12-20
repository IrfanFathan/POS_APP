import { Skeleton } from "@/components/ui";

export default function SellLoading() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading sale screen"
      className="mx-auto flex min-h-dvh w-full max-w-md flex-col bg-background"
    >
      <div className="bg-primary px-lg py-md safe-top-header">
        <Skeleton className="h-7 w-28 bg-on-primary/25" />
      </div>
      <div className="flex flex-col gap-md px-lg py-md pb-nav-safe">
        <Skeleton className="h-12 w-36 rounded-chip" />
        <div className="flex flex-wrap gap-sm">
          <Skeleton className="h-12 w-16 rounded-chip" />
          <Skeleton className="h-12 w-24 rounded-chip" />
          <Skeleton className="h-12 w-20 rounded-chip" />
        </div>
        <div className="grid grid-cols-1 gap-md min-[320px]:grid-cols-2">
          <Skeleton className="h-44 w-full rounded-card" />
          <Skeleton className="h-44 w-full rounded-card" />
          <Skeleton className="h-44 w-full rounded-card" />
          <Skeleton className="h-44 w-full rounded-card" />
        </div>
      </div>
    </div>
  );
}

