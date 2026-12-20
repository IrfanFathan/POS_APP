"use client";

import { useRouter } from "next/navigation";
import { ErrorRetry } from "@/components/ui";

type Props = {
  message: string;
};

export function RefreshErrorRetry({ message }: Props) {
  const router = useRouter();
  return <ErrorRetry message={message} onRetry={() => router.refresh()} />;
}
