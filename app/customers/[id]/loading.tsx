import { Skeleton } from "@/components/ui";

export default function CustomerDetailLoading() {
  return (
    <div
      role="status"
      aria-label="Loading customer account"
      className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-lg bg-background p-lg"
    >
      <Skeleton className="h-28 w-full rounded-card" />
      <Skeleton className="h-16 w-full rounded-button" />
      <Skeleton className="h-16 w-full rounded-button" />
      <Skeleton className="h-16 w-full rounded-button" />
      <Skeleton className="h-6 w-28" />
      <Skeleton className="h-20 w-full rounded-card" />
      <Skeleton className="h-20 w-full rounded-card" />
      <span className="sr-only">Loading customer account...</span>
    </div>
  );
}

