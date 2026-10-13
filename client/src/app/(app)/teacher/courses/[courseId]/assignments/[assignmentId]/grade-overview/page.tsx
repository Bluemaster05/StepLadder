'use client';

import { useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import TeacherProgressOverviewPage from '../progress-overview/page';

export default function TeacherGradeOverviewRedirect() {
  const router = useRouter();
  const params = useParams();

  useEffect(() => {
    if (params?.courseId && params?.assignmentId) {
      router.replace(
        `/teacher/courses/${params.courseId}/assignments/${params.assignmentId}/progress-overview`
      );
    }
  }, [router, params]);

  return <TeacherProgressOverviewPage />;
}
