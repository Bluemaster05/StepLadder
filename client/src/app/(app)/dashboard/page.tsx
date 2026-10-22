"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { getProfile } from "@/lib/api/auth.api";
import { dashboardPathFor } from "@/lib/routeAccess";

export default function DashboardRedirectPage() {
  const router = useRouter();

  useEffect(() => {
    async function determineRoleAndRedirect() {
      try {
        const res = await getProfile();
        if (res.success && res.data) {
          router.replace(dashboardPathFor(res.data.roles));
          return;
        }
      } catch { }
      router.replace("/student/dashboard");
    }

    determineRoleAndRedirect();
  }, [router]);

  return null;
}
