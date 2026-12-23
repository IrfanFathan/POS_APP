import { Skeleton } from "@/components/ui/Skeleton";

export default function ThankYouLoading() {
  return (
    <main
      data-testid="loading-shell"
      className="mx-auto flex min-h-dvh w-full max-w-md flex-col items-center justify-center bg-background px-lg py-xl"
    >
      <div
        role="status"
        aria-busy="true"
        aria-label="Loading receipt"
        className="flex w-full flex-col items-center gap-lg"
      >
        <span className="sr-only">Loading receipt</span>
        <Skeleton className="h-20 w-20 rounded-full" />
        <Skeleton className="h-8 w-44" />
        <Skeleton className="h-12 w-32" />
        <Skeleton className="h-24 w-full rounded-card" />
        <Skeleton className="h-16 w-full rounded-button" />
      </div>
    </main>
  );
}
