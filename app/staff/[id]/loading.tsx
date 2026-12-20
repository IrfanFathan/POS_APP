import { Skeleton } from "@/components/ui";

export default function StaffDetailLoading() {
  return (
    <div
      aria-busy="true"
      aria-label="Loading staff detail"
      className="mx-auto flex min-h-dvh w-full max-w-md flex-col bg-background"
    >
      <div className="bg-primary px-lg py-md safe-top-header">
        <Skeleton className="h-7 w-32 bg-on-primary/25" />
      </div>
      <div className="flex flex-col gap-md px-lg py-md pb-nav-safe">
        <Skeleton className="h-28 w-full rounded-card" />
        <Skeleton className="h-64 w-full rounded-card" />
        <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-sm">
          <Skeleton className="h-24 w-full rounded-card" />
          <Skeleton className="h-24 w-full rounded-card" />
        </div>
        <Skeleton className="h-28 w-full rounded-card" />
      </div>
    </div>
  );
}

