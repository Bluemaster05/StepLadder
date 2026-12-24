'use client';

import { Suspense } from 'react';
import { AdminPerformanceView } from '@/app/components/admin-performance';
import { useAdminPerformancePage } from '@/lib/hooks/useAdminPerformancePage';

function AdminPerformancePageContent() {
  const page = useAdminPerformancePage();
  return <AdminPerformanceView {...page} />;
}

export default function AdminPerformancePage() {
  return (
    <Suspense fallback={null}>
      <AdminPerformancePageContent />
    </Suspense>
  );
}
