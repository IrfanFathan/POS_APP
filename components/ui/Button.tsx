import { Loader2 } from "lucide-react";
import { useId } from "react";
import type { ButtonHTMLAttributes, ReactNode, Ref } from "react";
import { cn } from "@/lib/cn";

export type ButtonVariant =
  | "commit"
  | "primary"
  | "outlined"
  | "outlined-primary"
  | "outlined-danger"
  | "danger";

export type ButtonSize = "md" | "lg";

type Props = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> & {
  ref?: Ref<HTMLButtonElement>;
  children: ReactNode;
  variant?: ButtonVariant;
  size?: ButtonSize;
  isLoading?: boolean;
  loadingText?: string;
  disabledHint?: string;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
  fullWidth?: boolean;
};

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  commit: "bg-success text-on-success hover:brightness-95",
  primary: "bg-primary text-on-primary hover:bg-primary-active active:bg-primary-active",
  outlined:
    "bg-surface text-on-surface border border-outline hover:bg-surface-container",
  "outlined-primary":
    "bg-surface text-primary border border-primary hover:bg-primary-container/50",
  "outlined-danger":
    "bg-surface text-danger border border-danger hover:bg-danger-container/40",
  danger: "bg-danger text-on-danger hover:bg-danger-hover",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  md: "min-h-touch-min px-lg py-sm text-label-lg",
  lg: "min-h-[64px] px-xl py-md text-title-md",
};

export function Button({
  children,
  variant = "primary",
  size = "md",
  isLoading = false,
  loadingText,
  disabled = false,
  disabledHint,
  leftIcon,
  rightIcon,
  fullWidth = false,
  className,
  type = "button",
  "aria-describedby": ariaDescribedByProp,
  ...rest
}: Props) {
  const hintId = useId();
  const isDisabled = disabled || isLoading;
  const showDisabledHint = Boolean(disabled && !isLoading && disabledHint);

  const describedBy =
    [ariaDescribedByProp, showDisabledHint ? hintId : null]
      .filter(Boolean)
      .join(" ") || undefined;

  const buttonNode = (
    <button
      type={type}
      disabled={isDisabled}
      aria-busy={isLoading || undefined}
      aria-describedby={describedBy}
      className={cn(
        "inline-flex items-center justify-center gap-sm rounded-button font-semibold malayalam-text transition-[color,background-color,border-color,box-shadow,transform] duration-state-change ease-state-change active:scale-[0.98]",
        SIZE_CLASSES[size],
        isDisabled
          ? "bg-surface-container-high text-on-surface-variant border border-transparent cursor-not-allowed active:scale-100"
          : VARIANT_CLASSES[variant],
        fullWidth && "w-full",
        className,
      )}
      {...rest}
    >
      {isLoading ? (
        <Loader2 className="h-5 w-5 animate-spin shrink-0" aria-hidden="true" />
      ) : (
        leftIcon && (
          <span className="inline-flex shrink-0" aria-hidden="true">
            {leftIcon}
          </span>
        )
      )}
      <span>{isLoading && loadingText ? loadingText : children}</span>
      {!isLoading && rightIcon && (
        <span className="inline-flex shrink-0" aria-hidden="true">
          {rightIcon}
        </span>
      )}
    </button>
  );

  if (!showDisabledHint) {
    return buttonNode;
  }

  return (
    <div className={cn("flex flex-col gap-xs", fullWidth && "w-full")}>
      {buttonNode}
      <p
        id={hintId}
        className="text-label-md text-on-surface-variant text-center"
      >
        {disabledHint}
      </p>
    </div>
  );
}
