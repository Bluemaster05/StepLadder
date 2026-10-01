"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { getProfile } from "@/lib/api/auth.api";

export default function DashboardRedirectPage() {
  const router = useRouter();

  useEffect(() => {
    async function determineRoleAndRedirect() {
      try {
        const res = await getProfile();
        if (res.success && res.data) {
          const role = (res.data.role || "").toUpperCase();
          if (role === "TEACHER" || role === "PLATFORM_ADMIN") {
            router.replace("/teacher/dashboard");
            return;
          }
        }
      } catch { }
      router.replace("/student/dashboard");
    }

    determineRoleAndRedirect();
  }, [router]);

  return null;
}
