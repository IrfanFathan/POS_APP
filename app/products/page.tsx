import { ProductsListClient } from "@/components/catalog/ProductsListClient";
import { AppShell } from "@/components/layout/AppShell";
import { NoPermission } from "@/components/layout/NoPermission";
import { hasPermission } from "@/lib/auth/permissions";
import { checkRouteAccess } from "@/lib/auth/session";
import { getStoreCatalog } from "@/lib/catalog/queries";

export default async function ProductsPage() {
  const { staff, authorized } = await checkRouteAccess("products");

  if (!authorized) {
    return (
      <AppShell staff={staff} title="Products">
        <NoPermission message="Ask the shop owner for permission to view or manage the product catalog." />
      </AppShell>
    );
  }

  const { categories, products, error } = await getStoreCatalog(staff.storeId);
  const canEditPrice = hasPermission(staff, "edit_price");

  return (
    <AppShell staff={staff} title="Products" subtitle={staff.storeName}>
      <ProductsListClient
        initialCategories={categories}
        initialProducts={products}
        initialError={error}
        canEditPrice={canEditPrice}
      />
    </AppShell>
  );
}
