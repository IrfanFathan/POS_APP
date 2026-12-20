import { Skeleton } from "@/components/ui";

export default function WhatsAppSettingsLoading() {
  return (
    <div
      role="status"
      aria-label="Loading WhatsApp settings"
      className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-md bg-background p-lg"
    >
      <Skeleton className="h-28 w-full rounded-card" />
      <Skeleton className="h-28 w-full rounded-card" />
      <Skeleton className="h-20 w-full rounded-card" />
      <Skeleton className="h-16 w-full rounded-button" />
    </div>
  );
}

