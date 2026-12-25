"use client";

import { ChevronRight, Search, UserPlus, Users } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useMemo, useState } from "react";
import { InviteStaffSheet } from "@/components/staff/InviteStaffSheet";
import { RoleBadge } from "@/components/staff/RoleBadge";
import { Button, Chip, EmptyState, ErrorRetry } from "@/components/ui";
import { getStaffInitials } from "@/lib/auth/staff-validation";
import { cn } from "@/lib/cn";
import { formatPaise } from "@/lib/format";
import type { StaffMemberSummary } from "@/lib/staff/queries";

type FilterStatus = "all" | "active" | "inactive";

type Props = {
  initialMembers: StaffMemberSummary[];
  initialError: string | null;
  initialInviteOpen?: boolean;
};

export function StaffListClient({
  initialMembers,
  initialError,
  initialInviteOpen = false,
}: Props) {
  const router = useRouter();
  const searchId = useId();
  const [addedMembers, setAddedMembers] = useState<StaffMemberSummary[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<FilterStatus>("all");
  const [inviteOpen, setInviteOpen] = useState(initialInviteOpen);

  const members = useMemo(() => {
    const existingIds = new Set(initialMembers.map((member) => member.id));
    const uniqueAdded = addedMembers.filter(
      (member) => !existingIds.has(member.id),
    );
    return [...initialMembers, ...uniqueAdded];
  }, [initialMembers, addedMembers]);

  const filteredMembers = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return members.filter((member) => {
      if (statusFilter === "active" && !member.isActive) return false;
      if (statusFilter === "inactive" && member.isActive) return false;
      if (!query) return true;
      return (
        member.name.toLowerCase().includes(query) ||
        member.phone.includes(query)
      );
    });
  }, [members, searchQuery, statusFilter]);

  function handleInvited(newStaff: StaffMemberSummary) {
    setAddedMembers((prev) => [...prev, newStaff]);
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-md">
      <div className="flex flex-wrap items-center justify-between gap-sm">
        <p className="text-body-md text-on-surface-variant">
          Manage your shop team and their permissions.
        </p>
        <Button
          type="button"
          variant="primary"
          onClick={() => setInviteOpen(true)}
          leftIcon={<UserPlus className="h-5 w-5" aria-hidden="true" />}
        >
          Invite staff
        </Button>
      </div>

      {initialError ? (
        <ErrorRetry
          message={initialError}
          onRetry={() => router.refresh()}
        />
      ) : (
        <>
          <div className="flex flex-col gap-sm">
            <div className="relative flex items-center">
              <label htmlFor={searchId} className="sr-only">
                Search staff name or phone
              </label>
              <Search
                className="pointer-events-none absolute left-3 h-5 w-5 text-on-surface-variant"
                aria-hidden="true"
              />
              <input
                id={searchId}
                type="search"
                inputMode="search"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder="Search staff name or phone"
                className="min-h-touch-min w-full rounded-full border border-outline-variant bg-surface py-sm pl-10 pr-lg text-body-md text-on-surface shadow-sm transition-shadow placeholder:text-on-surface-variant focus:border-on-surface focus:shadow-card-float"
              />
            </div>

            <div
              role="group"
              aria-label="Filter staff status"
              className="flex flex-wrap items-center gap-sm"
            >
              {(
                [
                  { key: "all", label: "All" },
                  { key: "active", label: "Active" },
                  { key: "inactive", label: "Inactive" },
                ] as const
              ).map((option) => (
                <Chip
                  key={option.key}
                  selected={statusFilter === option.key}
                  onClick={() => setStatusFilter(option.key)}
                >
                  {option.label}
                </Chip>
              ))}
            </div>
          </div>

          <p aria-live="polite" className="sr-only">
            {filteredMembers.length}{" "}
            {filteredMembers.length === 1 ? "staff member" : "staff members"}{" "}
            shown
          </p>

          {filteredMembers.length === 0 ? (
            <EmptyState
              icon={<Users className="h-6 w-6" aria-hidden="true" />}
              title={
                members.length === 0
                  ? "No staff members yet"
                  : "No matching staff"
              }
              description={
                members.length === 0
                  ? "Invite a manager or cashier to start taking sales."
                  : "Try another name, phone number, or status filter."
              }
              action={
                members.length === 0 ? (
                  <Button
                    type="button"
                    variant="primary"
                    onClick={() => setInviteOpen(true)}
                  >
                    Invite staff
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="outlined"
                    onClick={() => {
                      setSearchQuery("");
                      setStatusFilter("all");
                    }}
                  >
                    Clear filters
                  </Button>
                )
              }
            />
          ) : (
            <ul className="flex flex-col gap-sm">
              {filteredMembers.map((member) => (
                <li key={member.id}>
                  <Link
                    href={`/staff/${member.id}`}
                    className={cn(
                      "flex min-h-[72px] items-center justify-between gap-md rounded-card border border-hairline-soft p-md shadow-sm transition-[background-color,box-shadow] duration-state-change hover:shadow-card-float",
                      member.isActive
                        ? "bg-surface hover:bg-surface-container-low"
                        : "bg-surface-container/60 text-on-surface-variant hover:bg-surface-container",
                    )}
                  >
                    <div className="flex min-w-0 items-center gap-md">
                      <span
                        aria-hidden="true"
                        className={cn(
                          "flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-title-md font-semibold",
                          member.role === "owner" && member.isActive
                            ? "bg-primary text-on-primary"
                            : "bg-surface-container text-on-surface",
                        )}
                      >
                        {getStaffInitials(member.name)}
                      </span>
                      <div className="flex min-w-0 flex-col gap-xs">
                        <div className="flex flex-wrap items-center gap-xs">
                          <span className="line-clamp-2 text-title-md text-on-surface malayalam-text">
                            {member.name}
                          </span>
                          <RoleBadge role={member.role} />
                          {!member.isActive && (
                            <span className="rounded-chip border border-outline-variant bg-surface-container px-sm py-0.5 text-label-sm text-on-surface-variant">
                              Inactive
                            </span>
                          )}
                        </div>
                        <span className="text-body-md text-on-surface-variant tabular-nums">
                          {member.isActive
                            ? `Today: ${formatPaise(member.todaySalesPaise)}`
                            : `+91 ${member.phone} • Inactive`}
                        </span>
                      </div>
                    </div>
                    <ChevronRight
                      className="h-5 w-5 shrink-0 text-on-surface-variant"
                      aria-hidden="true"
                    />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      <InviteStaffSheet
        isOpen={inviteOpen}
        onClose={() => setInviteOpen(false)}
        onInvited={handleInvited}
      />
    </div>
  );
}
