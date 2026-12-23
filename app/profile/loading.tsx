import { AppShellSkeleton } from "@/components/layout/AppShell";
import { Skeleton } from "@/components/ui";

export default function ProfileLoading() {
  return (
    <AppShellSkeleton
      label="Loading profile"
      headerTitleWidth="w-24"
      showBackButton
    >
      <Skeleton className="h-28 w-full rounded-card" />
      <Skeleton className="h-16 w-full rounded-button" />
    </AppShellSkeleton>
  );
}
