import { AppShellSkeleton } from "@/components/layout/AppShell";
import { Skeleton } from "@/components/ui";

export default function SalesLogLoading() {
  return (
    <AppShellSkeleton
      label="Loading sales log"
      headerTitleWidth="w-28"
      showBackButton
    >
      <Skeleton className="h-12 w-full rounded-button" />
      <div className="flex gap-sm">
        <Skeleton className="h-12 w-20 rounded-chip" />
        <Skeleton className="h-12 w-24 rounded-chip" />
        <Skeleton className="h-12 w-24 rounded-chip" />
      </div>
      <Skeleton className="h-20 w-full rounded-card" />
      <Skeleton className="h-20 w-full rounded-card" />
      <Skeleton className="h-20 w-full rounded-card" />
    </AppShellSkeleton>
  );
}
