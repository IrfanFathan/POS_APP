import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import CustomerDetailLoading from "./customers/[id]/loading";
import CustomersLoading from "./customers/loading";
import MoreLoading from "./more/loading";
import PrinterSettingsLoading from "./more/printer/loading";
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
  ["/sell", SellLoading, false],
  ["/customers", CustomersLoading, false],
  ["/customers/[id]", CustomerDetailLoading, true],
  ["/products", ProductsLoading, false],
  ["/products/new", NewProductLoading, true],
  ["/products/[id]", ProductEditLoading, true],
  ["/products/[id]/history", PriceHistoryLoading, true],
  ["/products/categories", CategoriesLoading, true],
  ["/reports", ReportsLoading, false],
  ["/reports/sales", SalesLogLoading, true],
  ["/reports/sales/[id]", SaleDetailLoading, true],
  ["/more", MoreLoading, false],
  ["/more/printer", PrinterSettingsLoading, true],
  ["/more/whatsapp", WhatsAppSettingsLoading, true],
  ["/staff", StaffLoading, true],
  ["/staff/[id]", StaffDetailLoading, true],
  ["/store", StoreLoading, true],
  ["/profile", ProfileLoading, true],
] as const;

describe("Route loading boundaries (F-07)", () => {
  it.each(APP_SHELL_LOADINGS)(
    "%s keeps AppShell widths, white top header, bottom nav dock, and sr-only status inside main",
    (route, LoadingComponent, expectsBackButton) => {
      const { container } = render(<LoadingComponent />);

      const shell = screen.getByTestId("loading-shell");
      expect(shell.className).toContain("max-w-md");
      if (route === "/reports") {
        expect(shell.className).toContain("md:max-w-4xl");
        expect(shell.className).toContain("lg:max-w-[1360px]");
      } else {
        expect(shell.className).toContain("md:max-w-3xl");
        expect(shell.className).toContain("lg:max-w-5xl");
      }

      const status = screen.getByRole("status");
      expect(status).toHaveAttribute("aria-busy", "true");
      expect(status.textContent?.trim().length).toBeGreaterThan(0);
      expect(status.closest("main")).not.toBeNull();
      expect(status.querySelector("header, main")).toBeNull();

      const header = container.querySelector("header.bg-surface.border-b");
      expect(header).not.toBeNull();
      expect(header).toHaveAttribute("aria-hidden", "true");
      expect(header?.className).toContain("safe-top-header");

      const headerLeft = container.querySelector("header > div:first-child");
      expect(headerLeft).not.toBeNull();
      expect(headerLeft?.children.length).toBe(expectsBackButton ? 2 : 1);

      const navDock = screen.getByTestId("loading-bottom-nav");
      expect(navDock).toHaveAttribute("aria-hidden", "true");
      expect(navDock.className).toContain("fixed");
      expect(navDock.className).toContain("bottom-0");
      expect(navDock.className).toContain("md:max-w-3xl");
      expect(navDock.className).toContain("lg:max-w-5xl");
    },
  );

  it("/sell/thank-you/[id] matches centered ThankYouClient width with sr-only status", () => {
    render(<ThankYouLoading />);
    const shell = screen.getByTestId("loading-shell");
    expect(shell.className).toContain("max-w-md");
    expect(shell.className).not.toContain("md:max-w-3xl");

    const status = screen.getByRole("status");
    expect(status).toHaveAttribute("aria-busy", "true");
    expect(status).toHaveTextContent("Loading receipt");
    expect(status.closest("main")).not.toBeNull();
  });
});
