import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, test } from "vitest";
import { Button } from "./Button";
import { Dialog } from "./Dialog";

function DialogHarness() {
  const [open, setOpen] = useState(false);

  return (
    <div>
      <button type="button" onClick={() => setOpen(true)}>
        Deactivate
      </button>
      <Dialog
        isOpen={open}
        onClose={() => setOpen(false)}
        title="Deactivate staff member?"
        description="They will be signed out immediately."
        footer={
          <>
            <Button variant="outlined" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button variant="danger" onClick={() => setOpen(false)}>
              Deactivate staff
            </Button>
          </>
        }
      />
    </div>
  );
}

describe("Dialog", () => {
  test("renders accessible dialog, supports Escape close, and restores focus", async () => {
    const user = userEvent.setup();
    render(<DialogHarness />);

    const trigger = screen.getByRole("button", { name: "Deactivate" });
    await user.click(trigger);

    const dialog = screen.getByRole("dialog", {
      name: "Deactivate staff member?",
    });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(
      screen.getByText("They will be signed out immediately."),
    ).toBeInTheDocument();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });
});

