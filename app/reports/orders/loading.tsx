import { AppShellSkeleton } from "@/components/layout/AppShell";
import { Skeleton } from "@/components/ui";

export default function OrdersLogLoading() {
  return (
    <AppShellSkeleton
      label="Loading orders log"
      headerTitleWidth="w-32"
      showBackButton
    >
      <Skeleton className="h-12 w-full rounded-button" />
      <Skeleton className="h-24 w-full rounded-card" />
      <Skeleton className="h-24 w-full rounded-card" />
    </AppShellSkeleton>
  );
}

