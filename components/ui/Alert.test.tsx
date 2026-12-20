import { render, screen } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import { Alert } from "./Alert";

describe("Alert", () => {
  test("renders danger alert with role=alert and info alert with role=status", () => {
    const { rerender } = render(
      <Alert variant="danger" title="Credit blocked">
        Select a customer before completing a credit sale.
      </Alert>,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("Credit blocked");

    rerender(<Alert variant="info">Price edits affect future sales only.</Alert>);
    expect(screen.getByRole("status")).toHaveTextContent(
      "Price edits affect future sales only.",
    );
  });
});

