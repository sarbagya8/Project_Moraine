import { TrekkerPortal } from "@/components/trekker/trekker-portal";

import { currentSession } from "@/lib/portal-auth";
import { redirect } from "next/navigation";

export default async function UserDashboardPage() {
  const session = await currentSession();
  if (session?.role !== "trekker") redirect("/user/login");
  return <TrekkerPortal trekkerId={session.subject} />;
}
