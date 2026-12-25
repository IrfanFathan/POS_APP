import { AppShellSkeleton } from "@/components/layout/AppShell";
import { Skeleton } from "@/components/ui";

export default function PaymentPendingLoading() {
  return (
    <AppShellSkeleton
      label="Loading payment pending orders"
      headerTitleWidth="w-40"
      showBackButton
    >
      <Skeleton className="h-12 w-full rounded-button" />
      <Skeleton className="h-32 w-full rounded-card" />
      <Skeleton className="h-32 w-full rounded-card" />
    </AppShellSkeleton>
  );
}

