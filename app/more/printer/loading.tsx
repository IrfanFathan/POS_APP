import { AppShellSkeleton } from "@/components/layout/AppShell";
import { Skeleton } from "@/components/ui/Skeleton";

export default function PrinterSettingsLoading() {
  return (
    <AppShellSkeleton
      label="Loading printer settings"
      headerTitleWidth="w-36"
      showBackButton
    >
      <Skeleton className="h-24 w-full rounded-card" />
      <Skeleton className="h-48 w-full rounded-card" />
      <Skeleton className="h-16 w-full rounded-button" />
    </AppShellSkeleton>
  );
}

