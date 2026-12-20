import { AppShell } from "@/components/layout/AppShell";
import { ProfileClient } from "@/components/profile/ProfileClient";
import { requireActiveStaff } from "@/lib/auth/session";

export default async function ProfilePage() {
  const staff = await requireActiveStaff();
  const backHref = staff.role === "cashier" ? "/sell" : "/more";
  const backLabel = staff.role === "cashier" ? "Back to sell" : "Back to more";

  return (
    <AppShell
      staff={staff}
      title="Profile"
      backHref={backHref}
      backLabel={backLabel}
    >
      <ProfileClient
        staff={{
          name: staff.name,
          phone: staff.phone,
          role: staff.role,
          storeName: staff.storeName,
        }}
      />
    </AppShell>
  );
}

