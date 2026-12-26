import { Tag } from "lucide-react";
import Link from "next/link";
import { ProductEditForm } from "@/components/catalog/ProductEditForm";
import { AppShell } from "@/components/layout/AppShell";
import { NoPermission } from "@/components/layout/NoPermission";
import { RefreshErrorRetry } from "@/components/layout/RefreshErrorRetry";
import { EmptyState } from "@/components/ui";
import { hasPermission } from "@/lib/auth/permissions";
import { checkRouteAccess } from "@/lib/auth/session";
import { getStoreCategories } from "@/lib/catalog/queries";
import { getStoreDetails } from "@/lib/store/queries";

export default async function NewProductPage() {
  const { staff, authorized } = await checkRouteAccess("products");
  const canEditPrice = hasPermission(staff, "edit_price");

  if (!authorized || !canEditPrice) {
    return (
      <AppShell
        staff={staff}
        title="Add Product"
        backHref={authorized ? "/products" : "/sell"}
        backLabel={authorized ? "Back to products" : "Back to sell"}
      >
        <NoPermission message="Ask the shop owner for price-edit permission before adding new products." />
      </AppShell>
    );
  }

  const [{ categories, error }, storeRes] = await Promise.all([
    getStoreCategories(staff.storeId),
    getStoreDetails(staff.storeId),
  ]);
  const storeQuickDefaults =
    storeRes.store &&
    storeRes.store.quickWeightsG &&
    storeRes.store.quickAmountsPaise &&
    storeRes.store.quickCounts
      ? {
          quickWeightsG: storeRes.store.quickWeightsG,
          quickAmountsPaise: storeRes.store.quickAmountsPaise,
          quickCounts: storeRes.store.quickCounts,
        }
      : undefined;

  return (
    <AppShell
      staff={staff}
      title="Add Product"
      subtitle={staff.storeName}
      backHref="/products"
      backLabel="Back to products"
    >
      {error ? (
        <RefreshErrorRetry message={error} />
      ) : categories.length === 0 ? (
        <EmptyState
          icon={<Tag className="h-6 w-6" aria-hidden="true" />}
          title="Add a category first"
          description="Products need a category such as Chicken, Cuts, or Eggs."
          action={
            <Link
              href="/products/categories"
              className="inline-flex min-h-touch-min items-center justify-center rounded-button bg-primary px-xl py-sm text-label-lg text-on-primary"
            >
              Open Categories
            </Link>
          }
        />
      ) : (
        <ProductEditForm
          mode="create"
          categories={categories}
          storeQuickDefaults={storeQuickDefaults}
          canEditPrice={canEditPrice}
        />
      )}
    </AppShell>
  );
}

