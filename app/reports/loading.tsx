import { Skeleton } from "@/components/ui";

export default function ReportsLoading() {
  return (
    <div
      role="status"
      aria-label="Loading reports"
      className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-md bg-background p-lg"
    >
      <div className="flex gap-sm">
        <Skeleton className="h-12 w-20 rounded-chip" />
        <Skeleton className="h-12 w-24 rounded-chip" />
        <Skeleton className="h-12 w-24 rounded-chip" />
      </div>
      <Skeleton className="h-28 w-full rounded-card" />
      <div className="grid grid-cols-1 gap-sm min-[400px]:grid-cols-3">
        <Skeleton className="h-20 w-full rounded-card" />
        <Skeleton className="h-20 w-full rounded-card" />
        <Skeleton className="h-20 w-full rounded-card" />
      </div>
      <Skeleton className="h-20 w-full rounded-card" />
      <Skeleton className="h-44 w-full rounded-card" />
    </div>
  );
}
