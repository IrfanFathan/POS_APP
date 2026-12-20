import { AlertCircle, RefreshCw } from "lucide-react";
import { cn } from "@/lib/cn";
import { Button } from "./Button";

type Props = {
  title?: string;
  message: string;
  onRetry: () => void;
  retryLabel?: string;
  isRetrying?: boolean;
  className?: string;
};

export function ErrorRetry({
  title = "Something went wrong",
  message,
  onRetry,
  retryLabel = "Retry",
  isRetrying = false,
  className,
}: Props) {
  return (
    <div
      role="alert"
      className={cn(
        "flex flex-col items-center gap-md rounded-card border border-danger/30 bg-danger-container px-lg py-xl text-center text-on-danger-container",
        className,
      )}
    >
      <AlertCircle className="h-8 w-8 shrink-0 text-danger" aria-hidden="true" />
      <div className="flex flex-col gap-xs">
        <p className="text-title-md">{title}</p>
        <p className="text-body-md">{message}</p>
      </div>
      <Button
        variant="outlined-primary"
        onClick={onRetry}
        isLoading={isRetrying}
        loadingText="Retrying..."
        leftIcon={<RefreshCw className="h-4 w-4" />}
      >
        {retryLabel}
      </Button>
    </div>
  );
}

