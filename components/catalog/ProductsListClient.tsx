"use client";

import { Package, Pencil, Plus, Search } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useMemo, useRef, useState } from "react";
import {
  Button,
  Chip,
  EmptyState,
  ErrorRetry,
  Switch,
} from "@/components/ui";
import { PRODUCT_IMAGE_PLACEHOLDER } from "@/lib/catalog/image-pipeline";
import type { CategorySummary, ProductSummary } from "@/lib/catalog/queries";
import { cn } from "@/lib/cn";
import { formatRate } from "@/lib/format";

type Props = {
  initialCategories: CategorySummary[];
  initialProducts: ProductSummary[];
  initialError: string | null;
  canEditPrice: boolean;
};

export function ProductsListClient({
  initialCategories,
  initialProducts,
  initialError,
  canEditPrice,
}: Props) {
  const router = useRouter();
  const searchId = useId();
  const togglingRef = useRef<Set<string>>(new Set());

  const initialSig = useMemo(
    () =>
      JSON.stringify(
        initialProducts.map((product) => [product.id, product.isActive]),
      ),
    [initialProducts],
  );

  const [activeMapOverride, setActiveMapOverride] = useState<{
    forSig: string;
    overrides: Record<string, boolean>;
  } | null>(null);
  const [togglingIds, setTogglingIds] = useState<Record<string, boolean>>({});
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [toggleError, setToggleError] = useState<string | null>(null);
  const [lastToggleRetry, setLastToggleRetry] = useState<{
    product: ProductSummary;
    nextActive: boolean;
  } | null>(null);
  const [failedUrls, setFailedUrls] = useState<Record<string, string>>({});

  const products = useMemo(() => {
    const overrides =
      activeMapOverride && activeMapOverride.forSig === initialSig
        ? activeMapOverride.overrides
        : {};
    return initialProducts.map((product) =>
      overrides[product.id] !== undefined
        ? { ...product, isActive: overrides[product.id]! }
        : product,
    );
  }, [initialProducts, initialSig, activeMapOverride]);

  const filteredProducts = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return products.filter((product) => {
      if (selectedCategory !== "all" && product.categoryId !== selectedCategory) {
        return false;
      }
      if (!query) return true;
      return (
        product.name.toLowerCase().includes(query) ||
        product.categoryName.toLowerCase().includes(query)
      );
    });
  }, [products, selectedCategory, searchQuery]);

  const groupedProducts = useMemo(() => {
    const groupOrder = new Map<string, number>();
    initialCategories.forEach((cat, idx) => groupOrder.set(cat.id, idx));

    const groups = new Map<
      string,
      { categoryId: string; categoryName: string; items: ProductSummary[] }
    >();

    for (const product of filteredProducts) {
      const existing = groups.get(product.categoryId);
      if (existing) {
        existing.items.push(product);
      } else {
        groups.set(product.categoryId, {
          categoryId: product.categoryId,
          categoryName: product.categoryName,
          items: [product],
        });
      }
    }

    return Array.from(groups.values()).sort(
      (a, b) =>
        (groupOrder.get(a.categoryId) ?? 999) -
        (groupOrder.get(b.categoryId) ?? 999),
    );
  }, [filteredProducts, initialCategories]);

  async function handleToggleActive(product: ProductSummary, nextActive: boolean) {
    if (togglingRef.current.has(product.id)) return;
    togglingRef.current.add(product.id);
    setTogglingIds((prev) => ({ ...prev, [product.id]: true }));
    setToggleError(null);
    setLastToggleRetry(null);

    try {
      const response = await fetch(`/api/products/${product.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ isActive: nextActive }),
      });
      const body = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setToggleError(body.error ?? "Could not update product status.");
        setLastToggleRetry({ product, nextActive });
        return;
      }

      setActiveMapOverride((prev) => ({
        forSig: initialSig,
        overrides: {
          ...(prev && prev.forSig === initialSig ? prev.overrides : {}),
          [product.id]: nextActive,
        },
      }));
      router.refresh();
    } catch {
      setToggleError("Network error. Could not update product status.");
      setLastToggleRetry({ product, nextActive });
    } finally {
      togglingRef.current.delete(product.id);
      setTogglingIds((prev) => {
        const next = { ...prev };
        delete next[product.id];
        return next;
      });
    }
  }

  if (initialError) {
    return (
      <ErrorRetry message={initialError} onRetry={() => router.refresh()} />
    );
  }

  return (
    <div className="flex flex-col gap-md">
      <div className="flex flex-wrap items-center justify-between gap-sm">
        <Link
          href="/products/categories"
          className="inline-flex min-h-touch-min items-center gap-xs rounded-button border border-outline bg-surface px-md py-sm text-label-lg text-on-surface hover:bg-surface-container"
        >
          <Pencil className="h-4 w-4 text-primary" aria-hidden="true" />
          <span>Edit categories</span>
        </Link>

        {canEditPrice && (
          <Link
            href="/products/new"
            className="inline-flex min-h-touch-min items-center gap-xs rounded-button bg-primary px-lg py-sm text-label-lg text-on-primary transition-colors hover:bg-primary-active"
          >
            <Plus className="h-5 w-5" aria-hidden="true" />
            <span>Add product</span>
          </Link>
        )}
      </div>

      {toggleError && (
        <ErrorRetry
          message={toggleError}
          isRetrying={Boolean(
            lastToggleRetry && togglingIds[lastToggleRetry.product.id],
          )}
          onRetry={() => {
            if (lastToggleRetry) {
              void handleToggleActive(
                lastToggleRetry.product,
                lastToggleRetry.nextActive,
              );
            } else {
              setToggleError(null);
            }
          }}
        />
      )}

      <div className="relative flex items-center">
        <label htmlFor={searchId} className="sr-only">
          Search product name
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
          placeholder="Search product name"
          className="min-h-touch-min w-full rounded-full border border-outline-variant bg-surface py-sm pl-10 pr-lg text-body-md text-on-surface shadow-sm transition-shadow placeholder:text-on-surface-variant focus:border-on-surface focus:shadow-card-float"
        />
      </div>

      <div
        role="group"
        aria-label="Filter products by category"
        className="flex flex-wrap items-center gap-sm"
      >
        <Chip
          selected={selectedCategory === "all"}
          onClick={() => setSelectedCategory("all")}
        >
          All
        </Chip>
        {initialCategories.map((category) => (
          <Chip
            key={category.id}
            selected={selectedCategory === category.id}
            onClick={() => setSelectedCategory(category.id)}
          >
            {category.name}
          </Chip>
        ))}
      </div>

      <p aria-live="polite" className="sr-only">
        {filteredProducts.length}{" "}
        {filteredProducts.length === 1 ? "product" : "products"} shown
      </p>

      {groupedProducts.length === 0 ? (
        <EmptyState
          icon={<Package className="h-6 w-6" aria-hidden="true" />}
          title={
            products.length === 0 ? "No products yet" : "No matching products"
          }
          description={
            products.length === 0
              ? "Add your first product to start selling."
              : "Try another search or category filter."
          }
          action={
            products.length === 0 && canEditPrice ? (
              <Link
                href="/products/new"
                className="inline-flex min-h-touch-min items-center justify-center rounded-button bg-primary px-xl py-sm text-label-lg text-on-primary"
              >
                Add product
              </Link>
            ) : products.length > 0 ? (
              <Button
                type="button"
                variant="outlined"
                onClick={() => {
                  setSearchQuery("");
                  setSelectedCategory("all");
                }}
              >
                Clear filters
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="flex flex-col gap-lg">
          {groupedProducts.map((group) => (
            <section key={group.categoryId} className="flex flex-col gap-sm">
              <h2 className="px-xs text-label-lg uppercase tracking-wide text-on-surface-variant malayalam-text">
                {group.categoryName}
              </h2>

              <ul className="grid grid-cols-1 gap-sm md:grid-cols-2">
                {group.items.map((product) => {
                  const hasValidImg = Boolean(
                    product.imageUrl &&
                      failedUrls[product.id] !== product.imageUrl,
                  );
                  const imgSrc = hasValidImg
                    ? product.imageUrl!
                    : PRODUCT_IMAGE_PLACEHOLDER;
                  return (
                    <li
                      key={product.id}
                      className={cn(
                        "flex flex-wrap items-center justify-between gap-sm rounded-card border border-outline-variant p-md shadow-sm transition-shadow hover:shadow-card-float",
                        product.isActive
                          ? "bg-surface"
                          : "bg-surface-container/80",
                      )}
                    >
                      <Link
                        href={`/products/${product.id}`}
                        className="flex min-h-touch-min min-w-[10.5rem] flex-1 items-center gap-md rounded-button"
                      >
                        <img
                          src={imgSrc}
                          alt=""
                          width={48}
                          height={48}
                          loading="lazy"
                          onError={() => {
                            if (product.imageUrl) {
                              setFailedUrls((prev) => ({
                                ...prev,
                                [product.id]: product.imageUrl!,
                              }));
                            }
                          }}
                          className="h-12 w-12 shrink-0 rounded-button bg-surface-container object-cover"
                        />
                        <div className="flex min-w-0 flex-col">
                          <span className="text-title-md text-on-surface malayalam-text">
                            {product.name}
                          </span>
                          <span className="text-body-md text-on-surface-variant tabular-nums">
                            {formatRate(product.pricePaise, product.unit)}
                            {!product.isActive ? " • Hidden" : ""}
                          </span>
                        </div>
                      </Link>

                      <Switch
                        label={`Active: ${product.name}`}
                        hideLabel
                        checked={product.isActive}
                        disabled={Boolean(togglingIds[product.id])}
                        onCheckedChange={(checked) =>
                          void handleToggleActive(product, checked)
                        }
                        className="shrink-0 gap-0 px-0"
                      />
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
