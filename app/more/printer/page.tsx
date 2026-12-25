import { MessageCircle, Printer } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { AppShell } from "@/components/layout/AppShell";
import { NoPermission } from "@/components/layout/NoPermission";
import { PrinterPaperSettings } from "@/components/reports/PrinterPaperSettings";
import { Alert } from "@/components/ui";
import { checkRouteAccess } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "Printer Settings — Chicken Shop POS",
};

export default async function PrinterSettingsPage() {
  const { staff, authorized } = await checkRouteAccess("more");
  if (!authorized) {
    return (
      <AppShell
        staff={staff}
        title="Printer Settings"
        backHref="/more"
        backLabel="Back to more"
      >
        <NoPermission />
      </AppShell>
    );
  }

  return (
    <AppShell
      staff={staff}
      title="Printer Settings"
      subtitle="Coming later"
      backHref="/more"
      backLabel="Back to more"
    >
      <div className="flex flex-1 flex-col gap-md">
        <PrinterPaperSettings />

        <Alert variant="info" title="Bluetooth thermal printing coming later">
          Direct Bluetooth thermal printing (58 mm &amp; 80 mm) is planned for
          the future Android app release. Right now you can print or save PDFs
          in A4, 80 mm, or 58 mm format using the browser print dialog, or share
          bills on WhatsApp.
        </Alert>

        <section
          aria-label="Planned printer options"
          className="flex flex-col gap-md rounded-card border border-outline-variant bg-surface p-lg"
        >
          <div className="flex items-center gap-md">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-surface-container text-on-surface-variant">
              <Printer className="h-6 w-6" aria-hidden="true" />
            </div>
            <div className="flex flex-col">
              <h2 className="text-title-lg text-on-surface">
                Bluetooth thermal printers
              </h2>
              <p className="text-body-md text-on-surface-variant">
                Not available in web version
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-xs border-t border-outline-variant pt-md text-body-md text-on-surface-variant">
            <p>• Supported paper widths: 58 mm and 80 mm (planned)</p>
            <p>• Auto-print bill after every sale (planned)</p>
            <p>• Bluetooth weighing scale integration (planned)</p>
          </div>
        </section>

        {staff.role === "owner" && (
          <Link
            href="/more/whatsapp"
            className="inline-flex min-h-[64px] w-full items-center justify-center gap-sm rounded-button border border-outline bg-surface px-md py-sm text-center text-label-lg text-on-surface hover:bg-surface-container"
          >
            <MessageCircle className="h-5 w-5 shrink-0 text-success" aria-hidden="true" />
            <span>Open WhatsApp &amp; bill settings</span>
          </Link>
        )}
      </div>
    </AppShell>
  );
}

