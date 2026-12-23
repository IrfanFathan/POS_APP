import { AppShellSkeleton } from "@/components/layout/AppShell";
import { Skeleton } from "@/components/ui";

export default function CustomerDetailLoading() {
  return (
    <AppShellSkeleton
      label="Loading customer account"
      headerTitleWidth="w-36"
      showBackButton
    >
      <Skeleton className="h-28 w-full rounded-card" />
      <Skeleton className="h-16 w-full rounded-button" />
      <Skeleton className="h-16 w-full rounded-button" />
      <Skeleton className="h-16 w-full rounded-button" />
      <Skeleton className="h-6 w-28" />
      <Skeleton className="h-20 w-full rounded-card" />
      <Skeleton className="h-20 w-full rounded-card" />
    </AppShellSkeleton>
  );
}
