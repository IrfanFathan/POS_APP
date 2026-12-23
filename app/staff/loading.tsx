import { AppShellSkeleton } from "@/components/layout/AppShell";
import { Skeleton } from "@/components/ui";

export default function StaffLoading() {
  return (
    <AppShellSkeleton label="Loading staff" headerTitleWidth="w-28" showBackButton>
      <div className="flex items-center justify-between gap-sm">
        <Skeleton className="h-5 w-44" />
        <Skeleton className="h-12 w-32 rounded-button" />
      </div>
      <Skeleton className="h-12 w-full rounded-button" />
      <div className="flex gap-sm">
        <Skeleton className="h-12 w-20 rounded-chip" />
        <Skeleton className="h-12 w-24 rounded-chip" />
        <Skeleton className="h-12 w-24 rounded-chip" />
      </div>
      <Skeleton className="h-20 w-full rounded-card" />
      <Skeleton className="h-20 w-full rounded-card" />
      <Skeleton className="h-20 w-full rounded-card" />
    </AppShellSkeleton>
  );
}
