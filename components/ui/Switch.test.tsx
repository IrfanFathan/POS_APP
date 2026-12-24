import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, test, vi } from "vitest";
import { Switch } from "./Switch";

describe("Switch", () => {
  test("toggles checked state via accessible role=switch", async () => {
    const user = userEvent.setup();
    const onCheckedChange = vi.fn();

    render(
      <Switch
        label="Can edit price"
        description="Allows changing product prices"
        checked={false}
        onCheckedChange={onCheckedChange}
      />,
    );

    const toggle = screen.getByRole("switch", { name: "Can edit price" });
    expect(toggle).toHaveAttribute("aria-checked", "false");

    await user.click(toggle);
    expect(onCheckedChange).toHaveBeenCalledWith(true);
  });

  test("blocks interaction when disabled", async () => {
    const user = userEvent.setup();
    const onCheckedChange = vi.fn();

    render(
      <Switch
        label="Active"
        checked={true}
        disabled
        onCheckedChange={onCheckedChange}
      />,
    );

    const toggle = screen.getByRole("switch", { name: "Active" });
    expect(toggle).toBeDisabled();
    await user.click(toggle);
    expect(onCheckedChange).not.toHaveBeenCalled();
  });

  test("visually distinguishes checked+disabled state from unchecked+disabled while keeping track size", () => {
    const { rerender } = render(
      <Switch
        label="Edit prices"
        checked={true}
        disabled
        onCheckedChange={vi.fn()}
      />,
    );

    const lockedOnToggle = screen.getByRole("switch", { name: "Edit prices" });
    const lockedOnTrack = lockedOnToggle.firstElementChild as HTMLElement;
    expect(lockedOnTrack).toHaveClass("h-7", "w-12", "bg-success-container", "border-success");
    expect(lockedOnTrack.querySelector("svg")).toBeInTheDocument();

    rerender(
      <Switch
        label="Edit prices"
        checked={false}
        disabled
        onCheckedChange={vi.fn()}
      />,
    );

    const lockedOffTrack = screen.getByRole("switch", { name: "Edit prices" })
      .firstElementChild as HTMLElement;
    expect(lockedOffTrack).toHaveClass(
      "h-7",
      "w-12",
      "bg-surface-container-high",
      "border-outline-variant",
    );
    expect(lockedOffTrack).not.toHaveClass("bg-success-container");
    expect(lockedOffTrack.querySelector("svg")).not.toBeInTheDocument();

    rerender(
      <Switch
        label="Edit prices"
        checked={true}
        onCheckedChange={vi.fn()}
      />,
    );

    const enabledOnTrack = screen.getByRole("switch", { name: "Edit prices" })
      .firstElementChild as HTMLElement;
    expect(enabledOnTrack).toHaveClass("h-7", "w-12", "bg-success", "border-success");
    expect(enabledOnTrack.querySelector("svg")).not.toBeInTheDocument();
  });
});

