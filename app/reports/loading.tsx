import {
  APP_SHELL_DASHBOARD_WIDTH,
  AppShellSkeleton,
} from "@/components/layout/AppShell";
import { Skeleton } from "@/components/ui";

export default function ReportsLoading() {
  return (
    <AppShellSkeleton
      label="Loading reports"
      headerTitleWidth="w-28"
      containerClassName={APP_SHELL_DASHBOARD_WIDTH}
    >
      <Skeleton className="h-16 w-full rounded-card" />
      <div className="grid grid-cols-1 gap-sm min-[360px]:grid-cols-2 lg:grid-cols-4">
        <Skeleton className="h-28 w-full rounded-card" />
        <Skeleton className="h-28 w-full rounded-card" />
        <Skeleton className="h-28 w-full rounded-card" />
        <Skeleton className="h-28 w-full rounded-card" />
      </div>
      <div className="grid grid-cols-2 gap-sm md:grid-cols-4">
        <Skeleton className="h-24 w-full rounded-card" />
        <Skeleton className="h-24 w-full rounded-card" />
        <Skeleton className="h-24 w-full rounded-card" />
        <Skeleton className="h-24 w-full rounded-card" />
      </div>
      <div className="grid grid-cols-1 gap-md lg:grid-cols-12">
        <Skeleton className="h-48 w-full rounded-card lg:col-span-8" />
        <Skeleton className="h-48 w-full rounded-card lg:col-span-4" />
      </div>
      <div className="grid grid-cols-1 gap-md lg:grid-cols-2">
        <Skeleton className="h-56 w-full rounded-card" />
        <Skeleton className="h-56 w-full rounded-card" />
      </div>
    </AppShellSkeleton>
  );
}
