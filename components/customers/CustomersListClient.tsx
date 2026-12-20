"use client";

import {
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
import { formatDisplayPhone } from "@/lib/customers/validation";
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

  const customers = useMemo(() => {
    const existingIds = new Set(initialCustomers.map((c) => c.id));
    const extras = addedCustomers.filter((c) => !existingIds.has(c.id));
    const merged = [...initialCustomers, ...extras];
    merged.sort((a, b) => {
      if (b.balancePaise !== a.balancePaise) {
        return b.balancePaise - a.balancePaise;
      }
      return a.name.localeCompare(b.name, "en-IN");
    });
    return merged;
  }, [initialCustomers, addedCustomers]);

  const summary = useMemo(() => {
    let totalDuePaise = 0;
    let dueCustomerCount = 0;
    for (const c of customers) {
      if (c.balancePaise > 0) {
        totalDuePaise += c.balancePaise;
        dueCustomerCount += 1;
      }
    }
    return { totalDuePaise, dueCustomerCount };
  }, [customers]);

  const filteredCustomers = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const digitsQuery = query.replace(/\D/g, "");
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
            (digitsQuery && customer.phone.replace(/\D/g, "").includes(digitsQuery))),
      );
      return matchesName || matchesPhone;
    });
  }, [customers, filter, searchQuery]);

  if (initialError) {
    return (
      <ErrorRetry message={initialError} onRetry={() => router.refresh()} />
    );
  }

  return (
    <div className="flex flex-1 flex-col gap-md">
      {/* Search input + Add customer action */}
      <div className="flex flex-col gap-sm">
        <div className="flex items-center gap-sm">
          <div className="relative flex min-w-0 flex-1 items-center">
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
              className="min-h-touch-min w-full rounded-button border border-outline bg-surface py-sm pl-10 pr-md text-body-md text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
            />
          </div>
          <Button
            type="button"
            variant="primary"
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
        <div className="flex items-center gap-md rounded-card border border-danger bg-danger-container px-lg py-md text-on-danger-container">
          <Wallet className="h-6 w-6 shrink-0" aria-hidden="true" />
          <p className="text-title-md tabular-nums">
            {summary.totalDuePaise > 0
              ? `Total due ${formatPaise(summary.totalDuePaise)} from ${summary.dueCustomerCount} ${summary.dueCustomerCount === 1 ? "customer" : "customers"}`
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
        <ul className="flex flex-col gap-sm">
          {filteredCustomers.map((customer) => {
            const hasDue = customer.balancePaise > 0;
            const hasAdvance = customer.balancePaise < 0;
            const displayPhone = formatDisplayPhone(customer.phone);
            return (
              <li key={customer.id}>
                <Link
                  href={`/customers/${customer.id}`}
                  className="flex min-h-16 items-center justify-between gap-md rounded-card border border-outline-variant bg-surface p-md transition-colors duration-state-change hover:bg-surface-container active:scale-[0.99]"
                >
                  <div className="flex min-w-0 items-center gap-md">
                    <div
                      aria-hidden="true"
                      className={cn(
                        "flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-title-md",
                        hasDue
                          ? "bg-primary-container text-on-primary-container"
                          : "bg-surface-container text-on-surface-variant",
                      )}
                    >
                      {getStaffInitials(customer.name)}
                    </div>
                    <div className="flex min-w-0 flex-col">
                      <span className="truncate text-title-md text-on-surface malayalam-text">
                        {customer.name}
                      </span>
                      <span className="truncate text-body-md text-on-surface-variant tabular-nums">
                        {displayPhone ?? "No phone saved"}
                      </span>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-xs">
                    {hasDue ? (
                      <span className="inline-flex items-center gap-xs text-title-md text-danger tabular-nums">
                        <Wallet className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>Due {formatPaise(customer.balancePaise)}</span>
                      </span>
                    ) : hasAdvance ? (
                      <span className="inline-flex items-center rounded-chip bg-success-container px-sm py-xs text-label-md text-on-success-container tabular-nums">
                        Advance {formatPaise(Math.abs(customer.balancePaise))}
                      </span>
                    ) : (
                      <span className="text-label-lg text-on-surface-variant">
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
          setAddedCustomers((prev) => [
            ...prev,
            { ...saved, balancePaise: 0 },
          ]);
          setAddOpen(false);
          router.refresh();
        }}
      />
    </div>
  );
}
