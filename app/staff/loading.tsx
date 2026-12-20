import { Skeleton } from "@/components/ui";

export default function StaffLoading() {
  return (
    <div
      aria-busy="true"
      aria-label="Loading staff"
      className="mx-auto flex min-h-dvh w-full max-w-md flex-col bg-background"
    >
      <div className="bg-primary px-lg py-md safe-top-header">
        <Skeleton className="h-7 w-28 bg-on-primary/25" />
      </div>
      <div className="flex flex-col gap-md px-lg py-md pb-nav-safe">
        <div className="flex items-center justify-between gap-sm">
          <Skeleton className="h-5 w-44" />
          <Skeleton className="h-12 w-32 rounded-button" />
        </div>
        <Skeleton className="h-12 w-full rounded-button" />
        <div className="flex gap-sm">
          <Skeleton className="h-12 w-20 rounded-chip" />
          <Skeleton className="h-12 w-24 rounded-chip" />
          <Skeleton className="h-12 w-24 rounded-chip" />
        </div>
        <Skeleton className="h-20 w-full rounded-card" />
        <Skeleton className="h-20 w-full rounded-card" />
        <Skeleton className="h-20 w-full rounded-card" />
      </div>
    </div>
  );
}

