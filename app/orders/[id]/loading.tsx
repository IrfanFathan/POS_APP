import { AppShellSkeleton } from "@/components/layout/AppShell";
import { Skeleton } from "@/components/ui";

export default function OrderDetailLoading() {
  return (
    <AppShellSkeleton
      label="Loading order details"
      headerTitleWidth="w-32"
      showBackButton
    >
      <Skeleton className="h-32 w-full rounded-card" />
      <Skeleton className="h-56 w-full rounded-card" />
      <Skeleton className="h-14 w-full rounded-button" />
    </AppShellSkeleton>
  );
}

