"use client";

import {
  CheckCircle2,
  ChevronRight,
  Search,
  SearchX,
  UserPlus,
  Users,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useMemo, useState } from "react";
import { Button, Chip, EmptyState, ErrorRetry } from "@/components/ui";
import { getStaffInitials } from "@/lib/auth/staff-validation";
import { cn } from "@/lib/cn";
import type { CustomerListItem } from "@/lib/customers/queries";
import {
  formatDisplayPhone,
  normalizePhoneSearchDigits,
  sortAndSummarizeCustomers,
} from "@/lib/customers/validation";
import { formatPaise } from "@/lib/format";
import { CustomerFormSheet } from "./CustomerFormSheet";

type FilterStatus = "all" | "due" | "paid";

type Props = {
  initialCustomers: CustomerListItem[];
  initialError: string | null;
  initialAddOpen?: boolean;
};

export function CustomersListClient({
  initialCustomers,
  initialError,
  initialAddOpen = false,
}: Props) {
  const router = useRouter();
  const searchId = useId();
  const [addedCustomers, setAddedCustomers] = useState<CustomerListItem[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [filter, setFilter] = useState<FilterStatus>("all");
  const [addOpen, setAddOpen] = useState(initialAddOpen);

  const { sorted: customers, totalDuePaise, dueCustomerCount } = useMemo(() => {
    const existingIds = new Set(initialCustomers.map((c) => c.id));
    const extras = addedCustomers.filter((c) => !existingIds.has(c.id));
    return sortAndSummarizeCustomers([...initialCustomers, ...extras]);
  }, [initialCustomers, addedCustomers]);

  const filteredCustomers = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const digitsQuery = normalizePhoneSearchDigits(query);
    return customers.filter((customer) => {
      const matchesFilter =
        filter === "all" ||
        (filter === "due" && customer.balancePaise > 0) ||
        (filter === "paid" && customer.balancePaise <= 0);
      if (!matchesFilter) return false;
      if (!query) return true;
      const matchesName = customer.name.toLowerCase().includes(query);
      const matchesPhone = Boolean(
        customer.phone &&
          (customer.phone.includes(query) ||
            (digitsQuery &&
              customer.phone.replace(/\D/g, "").includes(digitsQuery))),
      );
      return matchesName || matchesPhone;
    });
  }, [customers, filter, searchQuery]);

  if (initialError) {
    return (
      <ErrorRetry message={initialError} onRetry={() => router.refresh()} />
    );
  }

  const hasAnyDue = totalDuePaise > 0;

  return (
    <div className="flex flex-1 flex-col gap-md">
      {/* Search input + Add customer action */}
      <div className="flex flex-col gap-sm">
        <div className="flex flex-wrap items-center gap-sm">
          <div className="relative flex min-w-[180px] flex-1 items-center">
            <label htmlFor={searchId} className="sr-only">
              Search customers by name or phone
            </label>
            <Search
              className="pointer-events-none absolute left-3 h-5 w-5 text-on-surface-variant"
              aria-hidden="true"
            />
            <input
              id={searchId}
              type="search"
              inputMode="search"
              placeholder="Search name or phone"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="min-h-touch-min w-full rounded-full border border-outline-variant bg-surface py-sm pl-10 pr-md text-body-md text-on-surface shadow-sm transition-shadow placeholder:text-on-surface-variant focus:border-on-surface focus:shadow-card-float"
            />
          </div>
          <Button
            type="button"
            variant="primary"
            aria-label="Add customer"
            leftIcon={<UserPlus className="h-5 w-5" aria-hidden="true" />}
            onClick={() => setAddOpen(true)}
            className="shrink-0"
          >
            Add
          </Button>
        </div>

        {/* Filter chips */}
        <div
          role="group"
          aria-label="Filter customers"
          className="flex flex-wrap items-center gap-sm"
        >
          <Chip selected={filter === "all"} onClick={() => setFilter("all")}>
            All
          </Chip>
          <Chip selected={filter === "due"} onClick={() => setFilter("due")}>
            Has due
          </Chip>
          <Chip selected={filter === "paid"} onClick={() => setFilter("paid")}>
            Paid up
          </Chip>
        </div>

        {/* Total Outstanding Due summary card */}
        <div
          aria-live="polite"
          className={cn(
            "flex items-center gap-md rounded-card border px-md py-md shadow-sm",
            hasAnyDue
              ? "border-danger/30 bg-danger-container text-on-danger-container"
              : "border-success/30 bg-success-container text-on-success-container",
          )}
        >
          <span
            aria-hidden="true"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface/80"
          >
            {hasAnyDue ? (
              <Wallet className="h-5 w-5" />
            ) : (
              <CheckCircle2 className="h-5 w-5" />
            )}
          </span>
          <p className="text-title-md tabular-nums">
            {hasAnyDue
              ? `Total due ${formatPaise(totalDuePaise)} from ${dueCustomerCount} ${dueCustomerCount === 1 ? "customer" : "customers"}`
              : "All customers paid up"}
          </p>
        </div>
      </div>

      <p aria-live="polite" className="sr-only">
        {filteredCustomers.length}{" "}
        {filteredCustomers.length === 1 ? "customer" : "customers"} shown
      </p>

      {/* States */}
      {customers.length === 0 ? (
        <EmptyState
          icon={<Users className="h-6 w-6" aria-hidden="true" />}
          title="No customers yet"
          description="Add regular hotels, caterers, or credit buyers to track their balance."
          action={
            <Button
              type="button"
              variant="primary"
              leftIcon={<UserPlus className="h-5 w-5" aria-hidden="true" />}
              onClick={() => setAddOpen(true)}
            >
              Add customer
            </Button>
          }
        />
      ) : filteredCustomers.length === 0 ? (
        <EmptyState
          icon={<SearchX className="h-6 w-6" aria-hidden="true" />}
          title="No matching customers"
          description="Check the spelling or phone number, or add a new customer."
          action={
            <Button
              type="button"
              variant="outlined"
              onClick={() => {
                setSearchQuery("");
                setFilter("all");
              }}
            >
              Clear filters
            </Button>
          }
        />
      ) : (
        <ul className="grid grid-cols-1 gap-sm md:grid-cols-2">
          {filteredCustomers.map((customer) => {
            const hasDue = customer.balancePaise > 0;
            const hasAdvance = customer.balancePaise < 0;
            const displayPhone = formatDisplayPhone(customer.phone);
            return (
              <li key={customer.id}>
                <Link
                  href={`/customers/${customer.id}`}
                  className="flex min-h-16 flex-wrap items-center justify-between gap-sm rounded-card border border-hairline-soft bg-surface p-md shadow-sm transition-[border-color,box-shadow,transform] duration-state-change hover:border-outline hover:shadow-card-float active:scale-[0.99]"
                >
                  <div className="flex min-w-[10rem] flex-1 items-center gap-md">
                    <div
                      aria-hidden="true"
                      className={cn(
                        "flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full text-title-md",
                        hasDue
                          ? "bg-primary-container text-on-primary-container"
                          : "bg-surface-container text-on-surface-variant",
                      )}
                    >
                      {getStaffInitials(customer.name)}
                    </div>
                    <div className="flex min-w-0 flex-col">
                      <span className="break-words text-title-md text-on-surface malayalam-text">
                        {customer.name}
                      </span>
                      <span className="text-body-md text-on-surface-variant tabular-nums">
                        {displayPhone ?? "No phone saved"}
                      </span>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-xs pl-[3.75rem] min-[380px]:pl-0">
                    {hasDue ? (
                      <span className="inline-flex items-center gap-xs rounded-chip bg-danger-container px-sm py-xs text-label-md font-semibold text-on-danger-container tabular-nums">
                        <Wallet className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>Due {formatPaise(customer.balancePaise)}</span>
                      </span>
                    ) : hasAdvance ? (
                      <span className="inline-flex items-center rounded-chip bg-success-container px-sm py-xs text-label-md text-on-success-container tabular-nums">
                        Advance {formatPaise(Math.abs(customer.balancePaise))}
                      </span>
                    ) : (
                      <span className="inline-flex items-center rounded-chip bg-surface-container px-sm py-xs text-label-md text-on-surface-variant">
                        Paid up
                      </span>
                    )}
                    <ChevronRight
                      className="h-5 w-5 text-on-surface-variant"
                      aria-hidden="true"
                    />
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      <CustomerFormSheet
        isOpen={addOpen}
        mode="create"
        onClose={() => setAddOpen(false)}
        onSaved={(saved) => {
          setAddedCustomers((prev) => {
            if (prev.some((c) => c.id === saved.id)) return prev;
            return [...prev, { ...saved, balancePaise: 0 }];
          });
          setAddOpen(false);
          router.refresh();
        }}
      />
    </div>
  );
}
