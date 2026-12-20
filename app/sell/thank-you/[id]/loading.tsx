import { Skeleton } from "@/components/ui";

export default function ThankYouLoading() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading receipt"
      className="mx-auto flex min-h-dvh w-full max-w-md flex-col items-center justify-center gap-lg bg-background px-lg py-xl"
    >
      <Skeleton className="h-20 w-20 rounded-full" />
      <Skeleton className="h-8 w-44" />
      <Skeleton className="h-12 w-32" />
      <Skeleton className="h-24 w-full rounded-card" />
      <Skeleton className="h-16 w-full rounded-button" />
    </div>
  );
}

