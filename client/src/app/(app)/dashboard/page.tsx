import { redirect } from 'next/navigation';
import { dashboardPathFor } from '@/lib/routeAccess';
import { serverRoles } from '@/lib/server/serverLookup';
import { DashboardRedirect } from '../RedirectContainers';

/** /dashboard: the dashboard for the account's role. */
export default async function DashboardRedirectPage() {
  const roles = await serverRoles();
  if (roles) redirect(dashboardPathFor(roles));
  return <DashboardRedirect />;
}
