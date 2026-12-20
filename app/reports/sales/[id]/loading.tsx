import { Skeleton } from "@/components/ui";

export default function SaleDetailLoading() {
  return (
    <div
      role="status"
      aria-label="Loading bill details"
      className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-md bg-background p-lg"
    >
      <Skeleton className="h-24 w-full rounded-card" />
      <Skeleton className="h-36 w-full rounded-card" />
      <Skeleton className="h-28 w-full rounded-card" />
    </div>
  );
}

