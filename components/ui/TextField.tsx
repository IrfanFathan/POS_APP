import { AlertCircle } from "lucide-react";
import { useId } from "react";
import type { InputHTMLAttributes, ReactNode, Ref } from "react";
import { cn } from "@/lib/cn";

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "id"> & {
  ref?: Ref<HTMLInputElement>;
  id?: string;
  label: string;
  hint?: string;
  error?: string;
  leftAdornment?: ReactNode;
  rightAdornment?: ReactNode;
};

export function TextField({
  ref,
  id,
  label,
  hint,
  error,
  readOnly = false,
  disabled = false,
  leftAdornment,
  rightAdornment,
  className,
  "aria-describedby": ariaDescribedByProp,
  ...rest
}: Props) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const errorId = `${inputId}-error`;
  const hintId = `${inputId}-hint`;

  const describedBy =
    [
      ariaDescribedByProp,
      error ? errorId : null,
      !error && hint ? hintId : null,
    ]
      .filter(Boolean)
      .join(" ") || undefined;

  return (
    <div className="flex flex-col gap-xs">
      <label htmlFor={inputId} className="text-label-lg text-on-surface malayalam-text">
        {label}
      </label>

      <div
        className={cn(
          "flex min-h-touch-min items-center gap-sm rounded-button border px-md transition-colors duration-state-change ease-state-change has-[input:focus-visible]:outline has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-on-surface has-[input:focus-visible]:outline-offset-2",
          disabled
            ? "bg-surface-container-high border-outline-variant text-on-surface-variant"
            : readOnly
              ? "bg-surface-container border-outline-variant text-on-surface"
              : error
                ? "bg-surface border-danger text-on-surface"
                : "bg-surface border-outline text-on-surface focus-within:border-on-surface focus-within:ring-1 focus-within:ring-on-surface",
        )}
      >
        {leftAdornment && (
          <span
            className="inline-flex shrink-0 text-on-surface-variant"
            aria-hidden="true"
          >
            {leftAdornment}
          </span>
        )}
        <input
          ref={ref}
          id={inputId}
          readOnly={readOnly}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={cn(
            "w-full min-w-0 min-h-[46px] bg-transparent py-sm text-body-lg text-on-surface malayalam-text placeholder:text-on-surface-variant focus:outline-none focus-visible:outline-none disabled:cursor-not-allowed disabled:text-on-surface-variant",
            className,
          )}
          {...rest}
        />
        {rightAdornment && (
          <span className="inline-flex shrink-0 text-on-surface-variant">
            {rightAdornment}
          </span>
        )}
      </div>

      {hint && !error && (
        <p id={hintId} className="text-label-md text-on-surface-variant">
          {hint}
        </p>
      )}

      {error && (
        <p
          id={errorId}
          role="alert"
          className="inline-flex items-center gap-xs text-label-md text-danger"
        >
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </p>
      )}
    </div>
  );
}
