import { Skeleton } from "@/components/ui";

export default function ProductsLoading() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading products"
      className="mx-auto flex min-h-dvh w-full max-w-md flex-col bg-background"
    >
      <div className="bg-primary px-lg py-md safe-top-header">
        <Skeleton className="h-7 w-28 bg-on-primary/25" />
      </div>
      <div className="flex flex-col gap-md px-lg py-md pb-nav-safe">
        <div className="flex flex-wrap justify-between gap-sm">
          <Skeleton className="h-12 w-36 rounded-button" />
          <Skeleton className="h-12 w-32 rounded-button" />
        </div>
        <Skeleton className="h-12 w-full rounded-button" />
        <Skeleton className="h-20 w-full rounded-card" />
        <Skeleton className="h-20 w-full rounded-card" />
        <Skeleton className="h-20 w-full rounded-card" />
      </div>
    </div>
  );
}

