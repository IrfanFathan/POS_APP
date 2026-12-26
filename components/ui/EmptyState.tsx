import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

type Props = {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
};

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: Props) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center gap-md rounded-lg border border-outline-variant bg-surface px-lg py-2xl text-center shadow-sm",
        className,
      )}
    >
      {icon && (
        <span
          className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-surface-container text-on-surface-variant"
          aria-hidden="true"
        >
          {icon}
        </span>
      )}
      <div className="flex flex-col gap-xs malayalam-text">
        <p className="text-title-md text-on-surface">{title}</p>
        {description && (
          <p className="text-body-md text-on-surface-variant">{description}</p>
        )}
      </div>
      {action && <div className="mt-xs">{action}</div>}
    </div>
  );
}

