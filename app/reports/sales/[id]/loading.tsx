import { AppShellSkeleton } from "@/components/layout/AppShell";
import { Skeleton } from "@/components/ui";

export default function SaleDetailLoading() {
  return (
    <AppShellSkeleton
      label="Loading bill details"
      headerTitleWidth="w-32"
      showBackButton
    >
      <Skeleton className="h-24 w-full rounded-card" />
      <Skeleton className="h-36 w-full rounded-card" />
      <Skeleton className="h-28 w-full rounded-card" />
    </AppShellSkeleton>
  );
}
