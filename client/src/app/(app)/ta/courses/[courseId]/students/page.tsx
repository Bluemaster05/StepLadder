'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { getCourseById, getCourseMembers } from '@/lib/api/courses.api';
import {
  TeacherStudentsView,
  formatStudentsSequence,
  toStudentMemberItem,
  type StudentMemberItem,
} from '@/app/components/students';
import { loadErrorMessage, required } from '@/lib/api/required';

async function loadTaStudentsData(courseId: number): Promise<StudentMemberItem[]> {
  return required(await getCourseMembers(courseId)).map(toStudentMemberItem);
}

export default function TaCourseStudentsPage() {
  const params = useParams();
  const courseId = params?.courseId ? Number(params.courseId) : 1;

  const [courseTitle, setCourseTitle] = useState<string>('');
  const [sequenceSubtitle, setSequenceSubtitle] = useState<string>('');
  const [archived, setArchived] = useState<boolean>(false);
  const [students, setStudents] = useState<StudentMemberItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  // Changing it loads the page again
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    getCourseById(courseId)
      .then((res) => {
        if (cancelled || !res.success || !res.data) return;
        setCourseTitle(res.data.title);
        setSequenceSubtitle(formatStudentsSequence(res.data));
        setArchived(Boolean(res.data.archivedAt));
      })
      .catch(() => undefined);
    loadTaStudentsData(courseId)
      .then((loaded) => {
        if (!cancelled) setStudents(loaded);
      })
      .catch((err: unknown) => {
        if (!cancelled) setLoadError(loadErrorMessage(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [courseId, reloadKey]);

  const handleRetry = () => {
    setLoading(true);
    setLoadError(null);
    setReloadKey((key) => key + 1);
  };

  return (
    <TeacherStudentsView
      rolePrefix="ta"
      courseId={courseId}
      courseTitle={courseTitle}
      sequenceSubtitle={sequenceSubtitle}
      archived={archived}
      students={students}
      loading={loading}
      loadError={loadError}
      onRetry={handleRetry}
    />
  );
}
