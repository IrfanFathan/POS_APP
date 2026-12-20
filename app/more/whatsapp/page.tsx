import type { Metadata } from "next";
import { AppShell } from "@/components/layout/AppShell";
import { NoPermission } from "@/components/layout/NoPermission";
import { WhatsAppSettingsForm } from "@/components/reports/WhatsAppSettingsForm";
import { checkRouteAccess } from "@/lib/auth/session";
import { getWhatsAppSettings } from "@/lib/reports/queries";

export const metadata: Metadata = {
  title: "WhatsApp & Bill Settings — Chicken Shop POS",
};

export default async function WhatsAppSettingsPage() {
  const { staff, authorized } = await checkRouteAccess("store");
  if (!authorized) {
    return (
      <AppShell
        staff={staff}
        title="WhatsApp & Bill"
        backHref="/more"
        backLabel="Back to more"
      >
        <NoPermission message="Only the shop owner can change WhatsApp and bill settings." />
      </AppShell>
    );
  }

  const data = await getWhatsAppSettings(staff.storeId);

  return (
    <AppShell
      staff={staff}
      title="WhatsApp & Bill"
      subtitle={staff.storeName}
      backHref="/more"
      backLabel="Back to more"
    >
      <WhatsAppSettingsForm initialData={data} />
    </AppShell>
  );
}

