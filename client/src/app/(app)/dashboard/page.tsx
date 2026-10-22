"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { getProfile } from "@/lib/api/auth.api";
import { isStaffAccount } from "@/lib/routeAccess";

export default function DashboardRedirectPage() {
  const router = useRouter();

  useEffect(() => {
    async function determineRoleAndRedirect() {
      try {
        const res = await getProfile();
        if (res.success && res.data && isStaffAccount(res.data.roles)) {
          router.replace("/teacher/dashboard");
          return;
        }
      } catch { }
      router.replace("/student/dashboard");
    }

    determineRoleAndRedirect();
  }, [router]);

  return null;
}
