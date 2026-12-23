import { AppShellSkeleton } from "@/components/layout/AppShell";
import { Skeleton } from "@/components/ui";

export default function PriceHistoryLoading() {
  return (
    <AppShellSkeleton
      label="Loading price history"
      headerTitleWidth="w-32"
      showBackButton
    >
      <Skeleton className="h-20 w-full rounded-card" />
      <Skeleton className="h-20 w-full rounded-card" />
      <Skeleton className="h-20 w-full rounded-card" />
    </AppShellSkeleton>
  );
}
