import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CategorySummary } from "@/lib/catalog/queries";
import { CategoryManagerClient } from "./CategoryManagerClient";

const mockRefresh = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    refresh: mockRefresh,
  }),
}));

const sampleCategories: CategorySummary[] = [
  { id: "cat-1", name: "Chicken", sortOrder: 0, isActive: true, productCount: 2 },
  { id: "cat-2", name: "Other", sortOrder: 1, isActive: false, productCount: 0 },
];

describe("CategoryManagerClient", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
  });

  it("blocks deleting categories with products and confirms deleting empty categories", async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );

    render(
      <CategoryManagerClient
        initialCategories={sampleCategories}
        initialError={null}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Delete Chicken" }));
    expect(
      screen.getByRole("dialog", { name: 'Cannot delete "Chicken"' }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Got it" }));

    await user.click(screen.getByRole("button", { name: "Delete Other" }));
    expect(
      screen.getByRole("dialog", { name: 'Delete "Other"?' }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Delete" }));

    await waitFor(() => {
      expect(screen.getByText('Deleted "Other".')).toBeInTheDocument();
    });
    expect(mockRefresh).toHaveBeenCalled();
  });

  it("reorders categories via Move Up / Move Down buttons", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );

    render(
      <CategoryManagerClient
        initialCategories={sampleCategories}
        initialError={null}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Move Other up" }));

    await waitFor(() => {
      expect(screen.getByText("Category order saved.")).toBeInTheDocument();
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/categories/reorder",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ orderedIds: ["cat-2", "cat-1"] }),
      }),
    );
  });

  it("adds a new category via BottomSheet", async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          category: {
            id: "cat-3",
            name: "Eggs",
            sortOrder: 2,
            isActive: true,
            productCount: 0,
          },
        }),
        { status: 201, headers: { "content-type": "application/json" } },
      ),
    );

    render(
      <CategoryManagerClient
        initialCategories={sampleCategories}
        initialError={null}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Add category" }));
    await user.type(screen.getByLabelText("Category name"), "Eggs");
    await user.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => {
      expect(screen.getByText('Added "Eggs".')).toBeInTheDocument();
    });
  });
});

