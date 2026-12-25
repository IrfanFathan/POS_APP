"use client";

import { useState } from "react";
import { BottomSheet } from "@/components/ui";
import { readSavedPaperSize, type InvoiceData, type InvoicePaperSize } from "@/lib/invoice/template";
import { InvoicePrintActions } from "./InvoicePrintActions";
import { InvoiceTemplate } from "./InvoiceTemplate";

type Props = {
  isOpen: boolean;
  onClose: () => void;
  invoice: InvoiceData;
  title?: string;
  showWhatsApp?: boolean;
};

/**
 * Reusable modal/sheet displaying the canonical InvoiceTemplate for Bill Preview
 * or quick invoice inspection across Cart, Order Checkout, and History.
 */
export function InvoicePreviewSheet({
  isOpen,
  onClose,
  invoice,
  title = "Invoice preview",
  showWhatsApp = false,
}: Props) {
  const [paperSize, setPaperSize] = useState<InvoicePaperSize>(() =>
    readSavedPaperSize(),
  );

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      subtitle={`${invoice.storeName} • ${invoice.customerName}`}
      size="lg"
    >
      <div className="flex flex-col gap-md py-sm">
        <InvoiceTemplate invoice={invoice} paperSize={paperSize} />
        <InvoicePrintActions
          invoice={invoice}
          paperSize={paperSize}
          onPaperSizeChange={setPaperSize}
          showWhatsApp={showWhatsApp}
          compact
        />
      </div>
    </BottomSheet>
  );
}

