"use client";

import { useEffect, useState } from "react";
import { getProfile } from "@/lib/api/auth.api";
import {
  AdminDashboardView,
  DEFAULT_USER_NAME,
  formatUserName,
} from "@/app/components/dashboard";

export default function AdminDashboardPage() {
  const [userName, setUserName] = useState<string>(DEFAULT_USER_NAME);

  useEffect(() => {
    let cancelled = false;
    getProfile()
      .then((res) => {
        if (!cancelled && res.success && res.data) setUserName(formatUserName(res.data.email));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  return <AdminDashboardView userName={userName} />;
}
