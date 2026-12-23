import { AppShellSkeleton } from "@/components/layout/AppShell";
import { Skeleton } from "@/components/ui";

export default function StaffDetailLoading() {
  return (
    <AppShellSkeleton
      label="Loading staff detail"
      headerTitleWidth="w-32"
      showBackButton
    >
      <Skeleton className="h-28 w-full rounded-card" />
      <Skeleton className="h-64 w-full rounded-card" />
      <div className="grid grid-cols-1 gap-sm min-[360px]:grid-cols-2">
        <Skeleton className="h-24 w-full rounded-card" />
        <Skeleton className="h-24 w-full rounded-card" />
      </div>
      <Skeleton className="h-28 w-full rounded-card" />
    </AppShellSkeleton>
  );
}
