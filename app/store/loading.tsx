import { AppShellSkeleton } from "@/components/layout/AppShell";
import { Skeleton } from "@/components/ui";

export default function StoreLoading() {
  return (
    <AppShellSkeleton
      label="Loading store details"
      headerTitleWidth="w-36"
      showBackButton
    >
      <Skeleton className="h-24 w-full rounded-card" />
      <Skeleton className="h-80 w-full rounded-card" />
      <Skeleton className="h-16 w-full rounded-button" />
    </AppShellSkeleton>
  );
}
