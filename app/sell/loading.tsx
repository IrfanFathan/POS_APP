import { AppShellSkeleton } from "@/components/layout/AppShell";
import { Skeleton } from "@/components/ui";

export default function SellLoading() {
  return (
    <AppShellSkeleton label="Loading sale screen" headerTitleWidth="w-28">
      <Skeleton className="h-12 w-36 rounded-chip" />
      <div className="flex flex-wrap gap-sm">
        <Skeleton className="h-12 w-16 rounded-chip" />
        <Skeleton className="h-12 w-24 rounded-chip" />
        <Skeleton className="h-12 w-20 rounded-chip" />
      </div>
      <div className="grid grid-cols-1 gap-md min-[320px]:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
        <Skeleton className="h-44 w-full rounded-card" />
        <Skeleton className="h-44 w-full rounded-card" />
        <Skeleton className="h-44 w-full rounded-card" />
        <Skeleton className="h-44 w-full rounded-card" />
      </div>
    </AppShellSkeleton>
  );
}
