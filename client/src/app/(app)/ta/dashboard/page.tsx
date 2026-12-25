import { redirect } from 'next/navigation';

/** TAs are student accounts, and share the student dashboard. */
export default function TaDashboardRedirectPage() {
  redirect('/student/dashboard');
}
