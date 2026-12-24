import { render, screen } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

const { mockPathname } = vi.hoisted(() => ({
  mockPathname: vi.fn(() => "/sell"),
}));

vi.mock("next/navigation", () => ({
  usePathname: mockPathname,
}));

import { BottomNav } from "./BottomNav";

describe("BottomNav", () => {
  test("renders visible links with aria-current and active check cue", () => {
    mockPathname.mockReturnValue("/customers/cust-123");
    render(
      <BottomNav
        items={[
          { key: "sell", label: "Sell", href: "/sell" },
          { key: "customers", label: "Customers", href: "/customers" },
        ]}
      />,
    );

    expect(
      screen.getByRole("navigation", { name: "Primary navigation" }),
    ).toBeInTheDocument();

    const sellLink = screen.getByRole("link", { name: "Sell" });
    const customersLink = screen.getByRole("link", { name: "Customers" });

    expect(sellLink).not.toHaveAttribute("aria-current");
    expect(customersLink).toHaveAttribute("aria-current", "page");
    expect(sellLink.querySelectorAll("svg")).toHaveLength(1);
    expect(customersLink.querySelectorAll("svg")).toHaveLength(2);
    expect(screen.queryByRole("link", { name: "Products" })).not.toBeInTheDocument();
  });

  test("renders 5-tab navigation for owner and returns null when empty", () => {
    mockPathname.mockReturnValue("/more");
    const { rerender, container } = render(
      <BottomNav
        items={[
          { key: "sell", label: "Sell", href: "/sell" },
          { key: "customers", label: "Customers", href: "/customers" },
          { key: "products", label: "Products", href: "/products" },
          { key: "reports", label: "Reports", href: "/reports" },
          { key: "more", label: "More", href: "/more" },
        ]}
      />,
    );

    expect(screen.getAllByRole("link")).toHaveLength(5);
    const customersLink = screen.getByRole("link", { name: "Customers" });
    const customersText = screen.getByText("Customers");
    expect(customersLink.className).toContain("px-0.5");
    expect(customersText.className).toContain("text-label-sm");
    expect(customersText.className).toContain("tracking-normal");
    expect(screen.getByRole("link", { name: "More" })).toHaveAttribute(
      "aria-current",
      "page",
    );

    rerender(<BottomNav items={[]} />);
    expect(container.firstChild).toBeNull();
  });

  test.each(["/staff", "/staff/staff-1", "/store", "/more/whatsapp"])(
    "keeps More tab highlighted on %s",
    (routePath) => {
      mockPathname.mockReturnValue(routePath);
      render(
        <BottomNav
          items={[
            { key: "sell", label: "Sell", href: "/sell" },
            { key: "customers", label: "Customers", href: "/customers" },
            { key: "products", label: "Products", href: "/products" },
            { key: "reports", label: "Reports", href: "/reports" },
            { key: "more", label: "More", href: "/more" },
          ]}
        />,
      );

      expect(screen.getByRole("link", { name: "More" })).toHaveAttribute(
        "aria-current",
        "page",
      );
      expect(screen.getByRole("link", { name: "Sell" })).not.toHaveAttribute(
        "aria-current",
      );
    },
  );
});
