import type { Metadata } from "next";
import { OwnerSignupForm } from "@/components/auth/OwnerSignupForm";

export const metadata: Metadata = {
  title: "Owner & Store Setup — Chicken Shop POS",
};

export default function SignupPage() {
  return <OwnerSignupForm />;
}

