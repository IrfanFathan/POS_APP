import { Skeleton } from "@/components/ui";

export default function CustomersLoading() {
  return (
    <div
      role="status"
      aria-label="Loading customers"
      className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-md bg-background p-lg"
    >
      <Skeleton className="h-12 w-full rounded-button" />
      <div className="flex gap-sm">
        <Skeleton className="h-12 w-20 rounded-chip" />
        <Skeleton className="h-12 w-24 rounded-chip" />
        <Skeleton className="h-12 w-24 rounded-chip" />
      </div>
      <Skeleton className="h-16 w-full rounded-card" />
      <Skeleton className="h-20 w-full rounded-card" />
      <Skeleton className="h-20 w-full rounded-card" />
      <Skeleton className="h-20 w-full rounded-card" />
      <span className="sr-only">Loading customers...</span>
    </div>
  );
}

