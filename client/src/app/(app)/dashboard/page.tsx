"use client";

import { RedirectError } from "@/app/components/load-error";
import { getProfile } from "@/lib/api/auth.api";
import { required } from "@/lib/api/required";
import { useRedirect } from "@/lib/hooks/useRedirect";
import { dashboardPathFor } from "@/lib/routeAccess";

/** /dashboard: opens the dashboard for the account's role. */
export default function DashboardRedirectPage() {
  const redirect = useRedirect("dashboard", async () => {
    const profile = required(await getProfile());
    return dashboardPathFor(profile?.roles ?? []);
  });

  return <RedirectError {...redirect} />;
}
