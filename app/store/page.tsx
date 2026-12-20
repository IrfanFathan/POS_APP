import { AppShell } from "@/components/layout/AppShell";
import { NoPermission } from "@/components/layout/NoPermission";
import { RefreshErrorRetry } from "@/components/layout/RefreshErrorRetry";
import { StoreDetailsForm } from "@/components/store/StoreDetailsForm";
import { checkRouteAccess } from "@/lib/auth/session";
import { getStoreDetails } from "@/lib/store/queries";

export default async function StoreDetailsPage() {
  const { staff, authorized } = await checkRouteAccess("store");

  if (!authorized) {
    return (
      <AppShell
        staff={staff}
        title="Store Details"
        backHref={staff.role === "cashier" ? "/sell" : "/more"}
        backLabel={staff.role === "cashier" ? "Back to sell" : "Back to more"}
      >
        <NoPermission message="Only the shop owner can edit store details." />
      </AppShell>
    );
  }

  const { store, error } = await getStoreDetails(staff.storeId);

  return (
    <AppShell
      staff={staff}
      title="Store Details"
      subtitle={staff.storeName}
      backHref="/more"
      backLabel="Back to more"
    >
      {error || !store ? (
        <RefreshErrorRetry
          message={error ?? "Could not load store details. Try again."}
        />
      ) : (
        <StoreDetailsForm initialStore={store} />
      )}
    </AppShell>
  );
}

