'use client';

import { AdminEmailView } from '@/app/components/admin-email';
import { useAdminEmailPage } from '@/lib/hooks/useAdminEmailPage';

/** Platform admins: the mail server settings and every email the app sends. */
export default function AdminEmailPage() {
  const page = useAdminEmailPage();

  return (
    <AdminEmailView
      loading={page.loading}
      loadError={page.loadError}
      settings={page.settings}
      form={page.form}
      test={page.test}
      templates={page.templates}
    />
  );
}
