import { CategoryManagerClient } from "@/components/catalog/CategoryManagerClient";
import { AppShell } from "@/components/layout/AppShell";
import { NoPermission } from "@/components/layout/NoPermission";
import { checkRouteAccess } from "@/lib/auth/session";
import { getStoreCategories } from "@/lib/catalog/queries";

export default async function CategoriesPage() {
  const { staff, authorized } = await checkRouteAccess("products");

  if (!authorized) {
    return (
      <AppShell
        staff={staff}
        title="Categories"
        backHref="/sell"
        backLabel="Back to sell"
      >
        <NoPermission message="Only the owner or manager can manage categories." />
      </AppShell>
    );
  }

  const { categories, error } = await getStoreCategories(staff.storeId);

  return (
    <AppShell
      staff={staff}
      title="Categories"
      subtitle={staff.storeName}
      backHref="/products"
      backLabel="Back to products"
    >
      <CategoryManagerClient
        initialCategories={categories}
        initialError={error}
      />
    </AppShell>
  );
}

