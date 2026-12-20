import { ReceiptText } from "lucide-react";
import Link from "next/link";
import { z } from "zod";
import { RefreshErrorRetry } from "@/components/layout/RefreshErrorRetry";
import { ThankYouClient } from "@/components/sales/ThankYouClient";
import { EmptyState } from "@/components/ui";
import { requireActiveStaff } from "@/lib/auth/session";
import { getSaleReceiptData } from "@/lib/sales/queries";

const uuidSchema = z.uuid();

export default async function ThankYouPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const staff = await requireActiveStaff();
  const { id } = await params;

  if (!uuidSchema.safeParse(id).success) {
    return (
      <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center bg-background px-lg py-xl">
        <EmptyState
          icon={<ReceiptText className="h-6 w-6" aria-hidden="true" />}
          title="Receipt not found"
          description="This sale receipt could not be found."
          action={
            <Link
              href="/sell"
              className="inline-flex min-h-[64px] items-center justify-center rounded-button bg-primary px-xl py-md text-title-md font-semibold text-on-primary"
            >
              New Sale
            </Link>
          }
        />
      </main>
    );
  }

  const { receipt, notFound, error } = await getSaleReceiptData(
    staff.storeId,
    id,
  );

  if (error) {
    return (
      <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-lg bg-background px-lg py-xl">
        <RefreshErrorRetry message={error} />
        <Link
          href="/sell"
          className="inline-flex min-h-[64px] w-full items-center justify-center rounded-button bg-primary px-xl py-md text-title-md font-semibold text-on-primary"
        >
          New Sale
        </Link>
      </main>
    );
  }

  if (notFound || !receipt) {
    return (
      <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center bg-background px-lg py-xl">
        <EmptyState
          icon={<ReceiptText className="h-6 w-6" aria-hidden="true" />}
          title="Receipt not found"
          description="This sale receipt could not be found in your shop."
          action={
            <Link
              href="/sell"
              className="inline-flex min-h-[64px] items-center justify-center rounded-button bg-primary px-xl py-md text-title-md font-semibold text-on-primary"
            >
              New Sale
            </Link>
          }
        />
      </main>
    );
  }

  return <ThankYouClient receipt={receipt} />;
}

