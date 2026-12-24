import { ArrowRight, History, Package } from "lucide-react";
import Link from "next/link";
import { z } from "zod";
import { AppShell } from "@/components/layout/AppShell";
import { NoPermission } from "@/components/layout/NoPermission";
import { RefreshErrorRetry } from "@/components/layout/RefreshErrorRetry";
import { EmptyState } from "@/components/ui";
import { checkRouteAccess } from "@/lib/auth/session";
import { getProductPriceHistory } from "@/lib/catalog/queries";
import { formatRate } from "@/lib/format";

const uuidSchema = z.uuid();

function formatIstDateTime(iso: string): { date: string; time: string } {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return { date: "—", time: "" };
  }
  const date = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(parsed);
  const time = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "numeric",
    minute: "2-digit",
  }).format(parsed);
  return { date, time };
}

export default async function PriceHistoryPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { staff, authorized } = await checkRouteAccess("products");

  if (!authorized) {
    return (
      <AppShell
        staff={staff}
        title="Price History"
        backHref="/sell"
        backLabel="Back to sell"
      >
        <NoPermission message="Ask the shop owner to view price change history." />
      </AppShell>
    );
  }

  const { id } = await params;
  if (!uuidSchema.safeParse(id).success) {
    return (
      <AppShell
        staff={staff}
        title="Price History"
        backHref="/products"
        backLabel="Back to products"
      >
        <EmptyState
          icon={<Package className="h-6 w-6" aria-hidden="true" />}
          title="Product not found"
          description="This product could not be found in your shop."
          action={
            <Link
              href="/products"
              className="inline-flex min-h-touch-min items-center justify-center rounded-button bg-primary px-xl py-sm text-label-lg text-on-primary"
            >
              Back to products
            </Link>
          }
        />
      </AppShell>
    );
  }

  const { product, entries, notFound, error } = await getProductPriceHistory(
    staff.storeId,
    id,
  );

  if (error) {
    return (
      <AppShell
        staff={staff}
        title="Price History"
        backHref={`/products/${id}`}
        backLabel="Back to product"
      >
        <RefreshErrorRetry message={error} />
      </AppShell>
    );
  }

  if (notFound || !product) {
    return (
      <AppShell
        staff={staff}
        title="Price History"
        backHref="/products"
        backLabel="Back to products"
      >
        <EmptyState
          icon={<Package className="h-6 w-6" aria-hidden="true" />}
          title="Product not found"
          description="This product could not be found in your shop."
          action={
            <Link
              href="/products"
              className="inline-flex min-h-touch-min items-center justify-center rounded-button bg-primary px-xl py-sm text-label-lg text-on-primary"
            >
              Back to products
            </Link>
          }
        />
      </AppShell>
    );
  }

  return (
    <AppShell
      staff={staff}
      title="Price History"
      subtitle={product.name}
      backHref={`/products/${product.id}`}
      backLabel="Back to product"
    >
      {entries.length === 0 ? (
        <EmptyState
          icon={<History className="h-6 w-6" aria-hidden="true" />}
          title="No price changes yet"
          description="Future price updates will be recorded here automatically."
        />
      ) : (
        <ul className="flex flex-col gap-sm">
          {entries.map((entry) => {
            const { date, time } = formatIstDateTime(entry.createdAt);
            const roleLabel = entry.changedByRole
              ? ` (${entry.changedByRole.charAt(0).toUpperCase()}${entry.changedByRole.slice(1)})`
              : "";
            return (
              <li
                key={entry.id}
                className="flex flex-wrap items-center justify-between gap-md rounded-card border border-outline-variant bg-surface p-md"
              >
                <div className="flex min-w-0 flex-1 flex-col gap-xs">
                  <div className="flex flex-wrap items-center gap-sm tabular-nums">
                    {entry.oldPricePaise !== null ? (
                      <>
                        <span className="text-body-lg text-on-surface-variant line-through">
                          <span className="sr-only">Old price: </span>
                          {formatRate(entry.oldPricePaise, product.unit)}
                        </span>
                        <ArrowRight
                          className="h-4 w-4 shrink-0 text-on-surface-variant"
                          aria-hidden="true"
                        />
                        <span
                          className={
                            entry.isCurrent
                              ? "text-title-lg text-success"
                              : "text-title-lg text-on-surface"
                          }
                        >
                          <span className="sr-only">New price: </span>
                          {formatRate(entry.newPricePaise, product.unit)}
                        </span>
                      </>
                    ) : (
                      <span
                        className={
                          entry.isCurrent
                            ? "text-title-lg text-success"
                            : "text-title-lg text-on-surface"
                        }
                      >
                        Initial price:{" "}
                        {formatRate(entry.newPricePaise, product.unit)}
                      </span>
                    )}
                    {entry.isCurrent && (
                      <span className="rounded-chip bg-success-container px-sm py-0.5 text-label-sm text-on-success-container">
                        Current
                      </span>
                    )}
                  </div>
                  <p className="text-body-md text-on-surface-variant malayalam-text">
                    Changed by {entry.changedByName}
                    {roleLabel}
                  </p>
                </div>

                <div className="shrink-0 text-right tabular-nums">
                  <p className="text-label-md text-on-surface">{date}</p>
                  {time && (
                    <p className="text-label-sm text-on-surface-variant">
                      {time}
                    </p>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </AppShell>
  );
}
