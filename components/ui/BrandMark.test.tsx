import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { BrandMark } from "./BrandMark";

describe("BrandMark", () => {
  it("renders decorative hidden SVG by default without raw hex fills", () => {
    const { container } = render(<BrandMark variant="mono" />);
    const svg = container.querySelector("svg");
    expect(svg).toHaveAttribute("aria-hidden", "true");
    expect(svg?.querySelectorAll("path")).toHaveLength(2);
    expect(svg?.innerHTML).not.toMatch(/#[0-9a-f]{3,6}/i);
  });

  it("renders accessible titled image when title is provided", () => {
    render(<BrandMark variant="color" title="CutBill logo" />);
    expect(screen.getByRole("img", { name: "CutBill logo" })).toBeInTheDocument();
  });
});

