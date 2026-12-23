import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, test, vi } from "vitest";
import { SegmentedControl } from "./SegmentedControl";

describe("SegmentedControl", () => {
  test("renders options, supports click and arrow-key navigation skipping disabled options", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();

    render(
      <SegmentedControl
        label="Weight unit"
        value="kg"
        onChange={onChange}
        options={[
          { value: "kg", label: "kg" },
          { value: "piece", label: "piece", disabled: true },
          { value: "g", label: "g" },
        ]}
      />,
    );

    expect(
      screen.getByRole("radiogroup", { name: "Weight unit" }),
    ).toBeInTheDocument();

    const kgRadio = screen.getByRole("radio", { name: "kg" });
    const gRadio = screen.getByRole("radio", { name: "g" });

    expect(kgRadio.className).toContain("min-w-touch-min");
    expect(gRadio.className).toContain("min-w-touch-min");
    expect(kgRadio).toHaveAttribute("aria-checked", "true");
    expect(kgRadio).toHaveAttribute("tabindex", "0");
    expect(gRadio).toHaveAttribute("tabindex", "-1");

    kgRadio.focus();
    await user.keyboard("{ArrowRight}");
    expect(onChange).toHaveBeenCalledWith("g");
    expect(gRadio).toHaveFocus();

    await user.click(gRadio);
    expect(onChange).toHaveBeenCalledWith("g");
  });
});
