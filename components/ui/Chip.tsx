import { Check } from "lucide-react";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/cn";

type Props = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> & {
  children: ReactNode;
  selected?: boolean;
  icon?: ReactNode;
};

export function Chip({
  children,
  selected = false,
  disabled = false,
  icon,
  className,
  type = "button",
  ...rest
}: Props) {
  return (
    <button
      type={type}
      disabled={disabled}
      aria-pressed={selected}
      className={cn(
        "inline-flex min-h-touch-min max-w-full items-center justify-center gap-xs rounded-chip px-lg py-sm text-left text-label-md malayalam-text whitespace-normal transition-[color,background-color,border-color,box-shadow] duration-state-change ease-state-change",
        disabled
          ? "bg-surface-container-high text-on-surface-variant border border-outline-variant cursor-not-allowed"
          : selected
            ? "bg-primary text-on-primary border border-primary shadow-sm"
            : "bg-surface text-on-surface border border-outline hover:bg-surface-container hover:shadow-sm",
        className,
      )}
      {...rest}
    >
      {selected ? (
        <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
      ) : (
        icon && (
          <span className="inline-flex shrink-0" aria-hidden="true">
            {icon}
          </span>
        )
      )}
      <span>{children}</span>
    </button>
  );
}

