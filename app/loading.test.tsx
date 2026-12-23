import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import CustomerDetailLoading from "./customers/[id]/loading";
import CustomersLoading from "./customers/loading";
import WhatsAppSettingsLoading from "./more/whatsapp/loading";
import CategoriesLoading from "./products/categories/loading";
import PriceHistoryLoading from "./products/[id]/history/loading";
import ProductEditLoading from "./products/[id]/loading";
import ProductsLoading from "./products/loading";
import NewProductLoading from "./products/new/loading";
import ProfileLoading from "./profile/loading";
import ReportsLoading from "./reports/loading";
import SaleDetailLoading from "./reports/sales/[id]/loading";
import SalesLogLoading from "./reports/sales/loading";
import SellLoading from "./sell/loading";
import ThankYouLoading from "./sell/thank-you/[id]/loading";
import StaffDetailLoading from "./staff/[id]/loading";
import StaffLoading from "./staff/loading";
import StoreLoading from "./store/loading";

const APP_SHELL_LOADINGS = [
  ["/sell", SellLoading],
  ["/customers", CustomersLoading],
  ["/customers/[id]", CustomerDetailLoading],
  ["/products", ProductsLoading],
  ["/products/new", NewProductLoading],
  ["/products/[id]", ProductEditLoading],
  ["/products/[id]/history", PriceHistoryLoading],
  ["/products/categories", CategoriesLoading],
  ["/reports", ReportsLoading],
  ["/reports/sales", SalesLogLoading],
  ["/reports/sales/[id]", SaleDetailLoading],
  ["/more/whatsapp", WhatsAppSettingsLoading],
  ["/staff", StaffLoading],
  ["/staff/[id]", StaffDetailLoading],
  ["/store", StoreLoading],
  ["/profile", ProfileLoading],
] as const;

describe("Route loading boundaries (F-07)", () => {
  it.each(APP_SHELL_LOADINGS)(
    "%s keeps AppShell widths, red top header, and bottom nav skeleton",
    (_route, LoadingComponent) => {
      const { container } = render(<LoadingComponent />);

      const status = screen.getByRole("status");
      expect(status).toHaveAttribute("aria-busy", "true");
      expect(status.className).toContain("max-w-md");
      expect(status.className).toContain("md:max-w-3xl");
      expect(status.className).toContain("lg:max-w-5xl");

      const header = container.querySelector("header.bg-primary");
      expect(header).not.toBeNull();
      expect(header?.className).toContain("safe-top-header");

      const navDock = container.querySelector(
        '[data-testid="loading-bottom-nav"]',
      );
      expect(navDock).not.toBeNull();
      expect(navDock?.className).toContain("fixed");
      expect(navDock?.className).toContain("bottom-0");
      expect(navDock?.className).toContain("md:max-w-3xl");
      expect(navDock?.className).toContain("lg:max-w-5xl");
    },
  );

  it("/sell/thank-you/[id] matches centered ThankYouClient width", () => {
    render(<ThankYouLoading />);
    const status = screen.getByRole("status");
    expect(status).toHaveAttribute("aria-busy", "true");
    expect(status.className).toContain("max-w-md");
    expect(status.className).not.toContain("md:max-w-3xl");
  });
});

