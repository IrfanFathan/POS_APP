import { AppShellSkeleton } from "@/components/layout/AppShell";
import { Skeleton } from "@/components/ui/Skeleton";

export default function MoreLoading() {
  return (
    <AppShellSkeleton label="Loading more options" headerTitleWidth="w-20">
      <Skeleton className="h-20 w-full rounded-card" />
      <Skeleton className="h-80 w-full rounded-card" />
      <Skeleton className="h-16 w-full rounded-button" />
    </AppShellSkeleton>
  );
}

