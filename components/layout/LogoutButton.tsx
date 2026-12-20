"use client";

import { LogOut } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Button, ErrorRetry } from "@/components/ui";

export function LogoutButton() {
  const router = useRouter();
  const loggingOutRef = useRef(false);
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
      router.push("/login");
      router.refresh();
    } catch {
      setErrorMessage("Could not log out. Check your connection.");
    } finally {
      loggingOutRef.current = false;
      setIsLoggingOut(false);
    }
  }

  return (
    <div className="flex flex-col gap-sm">
      {errorMessage && (
        <ErrorRetry
          title="Logout failed"
          message={errorMessage}
          onRetry={() => void handleLogout()}
          isRetrying={isLoggingOut}
        />
      )}
      <Button
        variant="outlined"
        fullWidth
        isLoading={isLoggingOut}
        loadingText="Logging out..."
        leftIcon={<LogOut className="h-4 w-4" />}
        onClick={() => void handleLogout()}
      >
        Log out
      </Button>
    </div>
  );
}
