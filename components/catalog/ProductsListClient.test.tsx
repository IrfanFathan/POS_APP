import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { RefreshErrorRetry } from "@/components/layout/RefreshErrorRetry";
import { SYSTEM_UPDATE_MESSAGE } from "@/lib/supabase/errors";
import { ProductsListClient } from "./ProductsListClient";

const refreshMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: refreshMock, push: vi.fn() }),
}));

describe("Products & Thank You schema-error Retry screens", () => {
  it("ProductsListClient displays friendly update message and retries via router.refresh", async () => {
    refreshMock.mockReset();
    const user = userEvent.setup();

    render(
      <ProductsListClient
        initialCategories={[]}
        initialProducts={[]}
        initialError={SYSTEM_UPDATE_MESSAGE}
        canEditPrice={false}
      />,
    );

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent(
      "System update in progress, please try again in a minute",
    );
    await user.click(screen.getByRole("button", { name: /Retry/i }));
    expect(refreshMock).toHaveBeenCalledTimes(1);
  });

  it("RefreshErrorRetry (used by Thank You route) displays friendly update message and retries", async () => {
    refreshMock.mockReset();
    const user = userEvent.setup();

    render(<RefreshErrorRetry message={SYSTEM_UPDATE_MESSAGE} />);

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent(
      "System update in progress, please try again in a minute",
    );
    await user.click(screen.getByRole("button", { name: /Retry/i }));
    expect(refreshMock).toHaveBeenCalledTimes(1);
  });
});
