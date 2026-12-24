"use client";

import { LogOut } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Button, Dialog, ErrorRetry } from "@/components/ui";

export function LogoutButton() {
  const router = useRouter();
  const loggingOutRef = useRef(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleLogout(): Promise<void> {
    if (loggingOutRef.current) return;
    loggingOutRef.current = true;
    setIsLoggingOut(true);
    setErrorMessage(null);

    try {
      const response = await fetch("/api/auth/logout", { method: "POST" });
      if (!response.ok) {
        setErrorMessage("Could not log out. Try again.");
        return;
      }
      setConfirmOpen(false);
      router.push("/login");
      router.refresh();
    } catch {
      setErrorMessage("Could not log out. Check your connection.");
    } finally {
      loggingOutRef.current = false;
      setIsLoggingOut(false);
    }
  }

  function handleCloseDialog() {
    if (isLoggingOut) return;
    setConfirmOpen(false);
    setErrorMessage(null);
  }

  return (
    <>
      <Button
        variant="outlined"
        fullWidth
        leftIcon={<LogOut className="h-4 w-4" />}
        onClick={() => {
          setErrorMessage(null);
          setConfirmOpen(true);
        }}
      >
        Log out
      </Button>

      <Dialog
        isOpen={confirmOpen}
        onClose={handleCloseDialog}
        title="Log out?"
        description="You will need your phone number and 4-digit PIN to sign back in."
        closeOnBackdropClick={!isLoggingOut}
        footer={
          <div className="grid w-full grid-cols-1 gap-sm min-[400px]:grid-cols-2">
            <Button
              type="button"
              variant="outlined"
              disabled={isLoggingOut}
              onClick={handleCloseDialog}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="primary"
              isLoading={isLoggingOut}
              loadingText="Logging out..."
              leftIcon={<LogOut className="h-4 w-4" />}
              onClick={() => void handleLogout()}
            >
              Log out
            </Button>
          </div>
        }
      >
        {errorMessage && (
          <ErrorRetry
            title="Logout failed"
            message={errorMessage}
            onRetry={() => void handleLogout()}
            isRetrying={isLoggingOut}
          />
        )}
      </Dialog>
    </>
  );
}
