import { Package } from "lucide-react";
import Link from "next/link";
import { z } from "zod";
import { ProductEditForm } from "@/components/catalog/ProductEditForm";
import { AppShell } from "@/components/layout/AppShell";
import { NoPermission } from "@/components/layout/NoPermission";
import { RefreshErrorRetry } from "@/components/layout/RefreshErrorRetry";
import { EmptyState } from "@/components/ui";
import { hasPermission } from "@/lib/auth/permissions";
import { checkRouteAccess } from "@/lib/auth/session";
import { getStoreProductDetail } from "@/lib/catalog/queries";
import { getStoreDetails } from "@/lib/store/queries";

const uuidSchema = z.uuid();

export default async function ProductEditPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { staff, authorized } = await checkRouteAccess("products");

  if (!authorized) {
    return (
      <AppShell
        staff={staff}
        title="Edit Product"
        backHref="/sell"
        backLabel="Back to sell"
      >
        <NoPermission message="Only managers or the owner can edit product details." />
      </AppShell>
    );
  }

  const { id } = await params;
  if (!uuidSchema.safeParse(id).success) {
    return (
      <AppShell
        staff={staff}
        title="Edit Product"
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

  const [{ product, categories, notFound, error }, storeRes] = await Promise.all([
    getStoreProductDetail(staff.storeId, id),
    getStoreDetails(staff.storeId),
  ]);
  const canEditPrice = hasPermission(staff, "edit_price");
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

  if (error) {
    return (
      <AppShell
        staff={staff}
        title="Edit Product"
        backHref="/products"
        backLabel="Back to products"
      >
        <RefreshErrorRetry message={error} />
      </AppShell>
    );
  }

  if (notFound || !product) {
    return (
      <AppShell
        staff={staff}
        title="Edit Product"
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
      title="Edit Product"
      subtitle={product.name}
      backHref="/products"
      backLabel="Back to products"
    >
      <ProductEditForm
        mode="edit"
        categories={categories}
        initialProduct={product}
        storeQuickDefaults={storeQuickDefaults}
        canEditPrice={canEditPrice}
      />
    </AppShell>
  );
}

