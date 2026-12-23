import { AppShellSkeleton } from "@/components/layout/AppShell";
import { Skeleton } from "@/components/ui";

export default function WhatsAppSettingsLoading() {
  return (
    <AppShellSkeleton
      label="Loading WhatsApp settings"
      headerTitleWidth="w-40"
      showBackButton
    >
      <Skeleton className="h-28 w-full rounded-card" />
      <Skeleton className="h-28 w-full rounded-card" />
      <Skeleton className="h-20 w-full rounded-card" />
      <Skeleton className="h-16 w-full rounded-button" />
    </AppShellSkeleton>
  );
}
