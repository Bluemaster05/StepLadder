"use client";

import { useEffect, useState } from "react";
import { getProfile } from "@/lib/api/auth.api";
import {
  AdminDashboardView,
  DEFAULT_USER_NAME,
} from "@/app/components/dashboard";
import { formatFirstName } from "@/lib/userName";

export default function AdminDashboardPage() {
  const [userName, setUserName] = useState<string>(DEFAULT_USER_NAME);

  useEffect(() => {
    let cancelled = false;
    getProfile()
      .then((res) => {
        if (!cancelled && res.success && res.data) setUserName(formatFirstName(res.data));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  return <AdminDashboardView userName={userName} />;
}
