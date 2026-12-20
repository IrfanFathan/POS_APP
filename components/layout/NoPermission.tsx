import { Lock } from "lucide-react";
import Link from "next/link";

type Props = {
  message?: string;
};

export function NoPermission({
  message = "Ask the shop owner if you need access to this screen.",
}: Props) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-md py-2xl text-center">
      <div
        className="flex h-16 w-16 items-center justify-center rounded-full bg-danger-container text-on-danger-container"
        aria-hidden="true"
      >
        <Lock className="h-8 w-8" />
      </div>
      <h2 className="text-title-lg text-on-surface">You do not have access</h2>
      <p className="max-w-xs text-body-md text-on-surface-variant">{message}</p>
      <Link
        href="/sell"
        className="inline-flex min-h-touch-min items-center justify-center rounded-button bg-primary px-xl py-sm text-label-lg text-on-primary hover:brightness-95"
      >
        Go to Sell
      </Link>
    </div>
  );
}

