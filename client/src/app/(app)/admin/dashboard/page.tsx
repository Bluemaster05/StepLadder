"use client";

import { AdminDashboardView } from "@/app/components/dashboard";
import { useGreetingName } from "@/lib/hooks/useGreetingName";

export default function AdminDashboardPage() {
  const userName = useGreetingName();

  return <AdminDashboardView userName={userName} />;
}
