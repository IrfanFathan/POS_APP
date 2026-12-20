import { render, screen } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import { Button } from "./Button";
import { EmptyState } from "./EmptyState";

describe("EmptyState", () => {
  test("renders title, description, and action", () => {
    render(
      <EmptyState
        title="No products yet"
        description="Add your first chicken cut to start selling."
        action={<Button variant="primary">Add product</Button>}
      />,
    );

    expect(screen.getByText("No products yet")).toBeInTheDocument();
    expect(
      screen.getByText("Add your first chicken cut to start selling."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Add product" }),
    ).toBeInTheDocument();
  });
});

