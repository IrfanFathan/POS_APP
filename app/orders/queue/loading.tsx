import { AppShellSkeleton } from "@/components/layout/AppShell";
import { Skeleton } from "@/components/ui";

export default function ButcherQueueLoading() {
  return (
    <AppShellSkeleton
      label="Loading butcher queue"
      headerTitleWidth="w-36"
      showBackButton
    >
      <div className="flex gap-sm">
        <Skeleton className="h-12 w-20 rounded-chip" />
        <Skeleton className="h-12 w-24 rounded-chip" />
        <Skeleton className="h-12 w-24 rounded-chip" />
      </div>
      <Skeleton className="h-44 w-full rounded-card" />
      <Skeleton className="h-44 w-full rounded-card" />
    </AppShellSkeleton>
  );
}

