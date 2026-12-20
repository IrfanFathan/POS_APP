import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRef, useState } from "react";
import { describe, expect, test } from "vitest";
import { useDialogFocus } from "./use-dialog-focus";

function StackedModalHarness() {
  const [sheetOpen, setSheetOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const sheetRef = useRef<HTMLDivElement>(null);
  const confirmRef = useRef<HTMLDivElement>(null);

  useDialogFocus({
    isOpen: sheetOpen,
    onClose: () => setSheetOpen(false),
    containerRef: sheetRef,
  });

  useDialogFocus({
    isOpen: confirmOpen,
    onClose: () => setConfirmOpen(false),
    containerRef: confirmRef,
  });

  return (
    <div>
      <button type="button" onClick={() => setSheetOpen(true)}>
        Open sheet
      </button>
      {sheetOpen && (
        <div ref={sheetRef} role="dialog" aria-label="Sheet" tabIndex={-1}>
          <input type="hidden" value="ignored" />
          <button type="button" onClick={() => setConfirmOpen(true)}>
            Open confirm
          </button>
          <button type="button" onClick={() => setSheetOpen(false)}>
            Close sheet
          </button>
        </div>
      )}
      {confirmOpen && (
        <div ref={confirmRef} role="dialog" aria-label="Confirm" tabIndex={-1}>
          <button type="button" onClick={() => setConfirmOpen(false)}>
            Cancel confirm
          </button>
          <button type="button" onClick={() => setConfirmOpen(false)}>
            Yes
          </button>
        </div>
      )}
    </div>
  );
}

describe("useDialogFocus", () => {
  test("handles Shift+Tab wrap, stacked Escape (topmost only), and skips hidden inputs", async () => {
    const user = userEvent.setup();
    render(<StackedModalHarness />);

    await user.click(screen.getByRole("button", { name: "Open sheet" }));
    const openConfirmBtn = screen.getByRole("button", { name: "Open confirm" });
    const closeSheetBtn = screen.getByRole("button", { name: "Close sheet" });

    expect(openConfirmBtn).toHaveFocus();
    await user.tab({ shift: true });
    expect(closeSheetBtn).toHaveFocus();

    await user.click(openConfirmBtn);
    const cancelConfirmBtn = screen.getByRole("button", {
      name: "Cancel confirm",
    });
    const yesBtn = screen.getByRole("button", { name: "Yes" });
    expect(cancelConfirmBtn).toHaveFocus();

    await user.tab();
    expect(yesBtn).toHaveFocus();
    await user.tab();
    expect(cancelConfirmBtn).toHaveFocus();

    await user.keyboard("{Escape}");
    expect(
      screen.queryByRole("dialog", { name: "Confirm" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Sheet" })).toBeInTheDocument();
    expect(openConfirmBtn).toHaveFocus();

    await user.keyboard("{Escape}");
    expect(
      screen.queryByRole("dialog", { name: "Sheet" }),
    ).not.toBeInTheDocument();
  });
});

