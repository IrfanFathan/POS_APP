import { cn } from "@/lib/cn";
import type { StaffRole } from "@/lib/auth/permissions";

type Props = {
  role: StaffRole;
  className?: string;
};

const ROLE_STYLES: Record<StaffRole, { label: string; classes: string }> = {
  owner: {
    label: "Owner",
    classes: "bg-primary-container text-on-primary-container",
  },
  manager: {
    label: "Manager",
    classes: "bg-accent-container text-on-accent-container",
  },
  cashier: {
    label: "Cashier",
    classes: "bg-surface-container-high text-on-surface",
  },
};

export function RoleBadge({ role, className }: Props) {
  const { label, classes } = ROLE_STYLES[role];

  return (
    <span
      className={cn(
        "inline-flex items-center rounded-chip px-md py-xs text-label-md",
        classes,
        className,
      )}
    >
      {label}
    </span>
  );
}

