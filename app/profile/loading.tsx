import { Skeleton } from "@/components/ui";

export default function ProfileLoading() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading profile"
      className="mx-auto flex min-h-dvh w-full max-w-md flex-col bg-background"
    >
      <div className="bg-primary px-lg py-md safe-top-header">
        <Skeleton className="h-7 w-24 bg-on-primary/25" />
      </div>
      <div className="flex flex-col gap-md px-lg py-md pb-nav-safe">
        <Skeleton className="h-28 w-full rounded-card" />
        <Skeleton className="h-16 w-full rounded-button" />
      </div>
    </div>
  );
}

