import { Users } from "lucide-react";
import Link from "next/link";
import { z } from "zod";
import { AppShell } from "@/components/layout/AppShell";
import { NoPermission } from "@/components/layout/NoPermission";
import { RefreshErrorRetry } from "@/components/layout/RefreshErrorRetry";
import { StaffDetailClient } from "@/components/staff/StaffDetailClient";
import { EmptyState } from "@/components/ui";
import { checkRouteAccess } from "@/lib/auth/session";
import { getStoreStaffDetail } from "@/lib/staff/queries";

const uuidSchema = z.uuid();

export default async function StaffDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { staff, authorized } = await checkRouteAccess("staff");

  if (!authorized) {
    return (
      <AppShell
        staff={staff}
        title="Staff Detail"
        backHref="/more"
        backLabel="Back to more"
      >
        <NoPermission message="Only the shop owner can view or edit staff permissions." />
      </AppShell>
    );
  }

  const { id } = await params;
  if (!uuidSchema.safeParse(id).success) {
    return (
      <AppShell
        staff={staff}
        title="Staff Detail"
        backHref="/staff"
        backLabel="Back to staff"
      >
        <EmptyState
          icon={<Users className="h-6 w-6" aria-hidden="true" />}
          title="Staff member not found"
          description="This staff record could not be found in your shop."
          action={
            <Link
              href="/staff"
              className="inline-flex min-h-touch-min items-center justify-center rounded-button bg-primary px-xl py-md text-label-lg text-on-primary"
            >
              Back to staff
            </Link>
          }
        />
      </AppShell>
    );
  }

  const { member, notFound, error } = await getStoreStaffDetail(
    staff.storeId,
    id,
  );

  if (error) {
    return (
      <AppShell
        staff={staff}
        title="Staff Detail"
        backHref="/staff"
        backLabel="Back to staff"
      >
        <RefreshErrorRetry message={error} />
      </AppShell>
    );
  }

  if (notFound || !member) {
    return (
      <AppShell
        staff={staff}
        title="Staff Detail"
        backHref="/staff"
        backLabel="Back to staff"
      >
        <EmptyState
          icon={<Users className="h-6 w-6" aria-hidden="true" />}
          title="Staff member not found"
          description="This staff record could not be found in your shop."
          action={
            <Link
              href="/staff"
              className="inline-flex min-h-touch-min items-center justify-center rounded-button bg-primary px-xl py-md text-label-lg text-on-primary"
            >
              Back to staff
            </Link>
          }
        />
      </AppShell>
    );
  }

  return (
    <AppShell
      staff={staff}
      title="Staff Detail"
      subtitle={member.name}
      backHref="/staff"
      backLabel="Back to staff"
    >
      <StaffDetailClient initialMember={member} />
    </AppShell>
  );
}
