'use client';

import { useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import TaProgressOverviewPage from '../progress-overview/page';

export default function TaGradeOverviewRedirect() {
  const router = useRouter();
  const params = useParams();

  useEffect(() => {
    if (params?.courseId && params?.assignmentId) {
      router.replace(
        `/ta/courses/${params.courseId}/assignments/${params.assignmentId}/progress-overview`
      );
    }
  }, [router, params]);

  return <TaProgressOverviewPage />;
}
