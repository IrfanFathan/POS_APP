import { AppShell } from "@/components/layout/AppShell";
import { NoPermission } from "@/components/layout/NoPermission";
import { StaffListClient } from "@/components/staff/StaffListClient";
import { checkRouteAccess } from "@/lib/auth/session";
import { getStoreStaffList } from "@/lib/staff/queries";

export default async function StaffPage({
  searchParams,
}: {
  searchParams: Promise<{ invite?: string }>;
}) {
  const { staff, authorized } = await checkRouteAccess("staff");

  if (!authorized) {
    return (
      <AppShell
        staff={staff}
        title="Staff"
        backHref="/more"
        backLabel="Back to more"
      >
        <NoPermission message="Only the shop owner can manage staff and permissions." />
      </AppShell>
    );
  }

  const [{ members, error }, resolvedSearchParams] = await Promise.all([
    getStoreStaffList(staff.storeId),
    searchParams,
  ]);

  return (
    <AppShell
      staff={staff}
      title="Staff"
      subtitle={staff.storeName}
      backHref="/more"
      backLabel="Back to more"
    >
      <StaffListClient
        initialMembers={members}
        initialError={error}
        initialInviteOpen={resolvedSearchParams.invite === "1"}
      />
    </AppShell>
  );
}

