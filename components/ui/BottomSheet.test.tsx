import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, test } from "vitest";
import { BottomSheet } from "./BottomSheet";
import { Button } from "./Button";

function SheetHarness({
  withFooter = true,
  closeOnBackdropClick = true,
  compact = false,
  subtitleClassName,
}: {
  withFooter?: boolean;
  closeOnBackdropClick?: boolean;
  compact?: boolean;
  subtitleClassName?: string;
}) {
  const [open, setOpen] = useState(false);

  return (
    <div>
      <button type="button" onClick={() => setOpen(true)}>
        Open sheet
      </button>
      <BottomSheet
        isOpen={open}
        onClose={() => setOpen(false)}
        compact={compact}
        title="ബ്രോയിലർ ചിക്കൻ"
        subtitle="₹220/kg"
        subtitleClassName={subtitleClassName}
        closeOnBackdropClick={closeOnBackdropClick}
        footer={withFooter ? <Button variant="primary">Add to cart</Button> : undefined}
      >
        <button type="button">500g</button>
      </BottomSheet>
    </div>
  );
}

describe("BottomSheet", () => {
  test("opens with dialog semantics, traps Tab, closes on Escape, and restores focus", async () => {
    const user = userEvent.setup();
    render(<SheetHarness />);

    const trigger = screen.getByRole("button", { name: "Open sheet" });
    await user.click(trigger);

    const dialog = screen.getByRole("dialog", { name: "ബ്രോയിലർ ചിക്കൻ" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog).toHaveClass("max-h-[90dvh]");
    expect(dialog).not.toHaveClass("compact-sheet-surface");

    const closeBtn = screen.getByRole("button", { name: "Close sheet" });
    const quickBtn = screen.getByRole("button", { name: "500g" });
    const addBtn = screen.getByRole("button", { name: "Add to cart" });

    expect(closeBtn).toHaveFocus();

    await user.tab();
    expect(quickBtn).toHaveFocus();
    await user.tab();
    expect(addBtn).toHaveFocus();
    await user.tab();
    expect(closeBtn).toHaveFocus();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  test("applies safe-bottom-bar on body when footer is omitted", async () => {
    const user = userEvent.setup();
    render(<SheetHarness withFooter={false} closeOnBackdropClick={false} />);

    await user.click(screen.getByRole("button", { name: "Open sheet" }));
    const quickBtn = screen.getByRole("button", { name: "500g" });
    expect(quickBtn.parentElement).toHaveClass("safe-bottom-bar");
  });

  test("uses text-on-surface-variant subtitle by default and supports subtitleClassName override", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<SheetHarness />);

    await user.click(screen.getByRole("button", { name: "Open sheet" }));
    const defaultSubtitle = screen.getByText("₹220/kg");
    expect(defaultSubtitle).toHaveClass("text-on-surface-variant");
    expect(defaultSubtitle).not.toHaveClass("text-primary");

    rerender(<SheetHarness subtitleClassName="text-primary" />);
    const primarySubtitle = screen.getByText("₹220/kg");
    expect(primarySubtitle).toHaveClass("text-primary");
    expect(primarySubtitle).not.toHaveClass("text-on-surface-variant");
  });

  test("adds compact-sheet-surface alongside base max-h-[90dvh] only when compact is true", async () => {
    const user = userEvent.setup();
    render(<SheetHarness compact />);

    await user.click(screen.getByRole("button", { name: "Open sheet" }));
    const dialog = screen.getByRole("dialog", { name: "ബ്രോയിലർ ചിക്കൻ" });
    expect(dialog).toHaveClass("max-h-[90dvh]");
    expect(dialog).toHaveClass("compact-sheet-surface");
  });
});
