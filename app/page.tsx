import { redirect } from "next/navigation";
import { getActiveStaffContext } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const staff = await getActiveStaffContext();
  if (staff) {
    redirect("/sell");
  }
  redirect("/login");
}
