import { AppShellSkeleton } from "@/components/layout/AppShell";
import { Skeleton } from "@/components/ui";

export default function ProductsLoading() {
  return (
    <AppShellSkeleton label="Loading products" headerTitleWidth="w-28">
      <div className="flex flex-wrap justify-between gap-sm">
        <Skeleton className="h-12 w-36 rounded-button" />
        <Skeleton className="h-12 w-32 rounded-button" />
      </div>
      <Skeleton className="h-12 w-full rounded-button" />
      <Skeleton className="h-20 w-full rounded-card" />
      <Skeleton className="h-20 w-full rounded-card" />
      <Skeleton className="h-20 w-full rounded-card" />
    </AppShellSkeleton>
  );
}
