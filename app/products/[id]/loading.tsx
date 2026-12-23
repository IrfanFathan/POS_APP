import { AppShellSkeleton } from "@/components/layout/AppShell";
import { Skeleton } from "@/components/ui";

export default function ProductEditLoading() {
  return (
    <AppShellSkeleton
      label="Loading product"
      headerTitleWidth="w-32"
      showBackButton
    >
      <Skeleton className="h-28 w-full rounded-card" />
      <Skeleton className="h-48 w-full rounded-card" />
      <Skeleton className="h-24 w-full rounded-card" />
      <Skeleton className="h-16 w-full rounded-button" />
    </AppShellSkeleton>
  );
}
