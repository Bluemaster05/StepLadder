'use client';

import { Suspense } from 'react';
import { AdminPerformanceView } from '@/app/components/admin-performance';
import { useCanManagePlatform } from '@/lib/hooks/useAccountRoles';
import { useAdminPerformancePage } from '@/lib/hooks/useAdminPerformancePage';

function AdminPerformancePageContent() {
  const page = useAdminPerformancePage();
  return <AdminPerformanceView {...page} canManage={useCanManagePlatform()} />;
}

export default function AdminPerformancePage() {
  return (
    <Suspense fallback={null}>
      <AdminPerformancePageContent />
    </Suspense>
  );
}
