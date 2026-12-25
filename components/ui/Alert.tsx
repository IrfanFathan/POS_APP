import { AlertCircle, CheckCircle2, Info } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export type AlertVariant = "info" | "success" | "danger" | "neutral";

type Props = {
  id?: string;
  variant?: AlertVariant;
  title?: string;
  children: ReactNode;
  role?: "alert" | "status";
  className?: string;
};

const VARIANT_CLASSES: Record<AlertVariant, string> = {
  info: "bg-accent-container text-on-accent-container border-accent/30",
  success: "bg-success-container text-on-success-container border-success/30",
  danger: "bg-danger-container text-on-danger-container border-danger/30",
  neutral: "bg-surface-container text-on-surface border-outline-variant",
};

function AlertIcon({ variant }: { variant: AlertVariant }) {
  switch (variant) {
    case "success":
      return <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />;
    case "danger":
      return <AlertCircle className="h-5 w-5 shrink-0" aria-hidden="true" />;
    case "info":
    case "neutral":
      return <Info className="h-5 w-5 shrink-0" aria-hidden="true" />;
  }
}

export function Alert({
  id,
  variant = "info",
  title,
  children,
  role,
  className,
}: Props) {
  const resolvedRole = role ?? (variant === "danger" ? "alert" : "status");

  return (
    <div
      id={id}
      role={resolvedRole}
      className={cn(
        "flex items-start gap-sm rounded-button border px-md py-md text-body-md",
        VARIANT_CLASSES[variant],
        className,
      )}
    >
      <span className="mt-0.5 shrink-0">
        <AlertIcon variant={variant} />
      </span>
      <div className="flex flex-col gap-xs min-w-0 malayalam-text">
        {title && <p className="text-label-lg">{title}</p>}
        <div className="text-body-md">{children}</div>
      </div>
    </div>
  );
}

