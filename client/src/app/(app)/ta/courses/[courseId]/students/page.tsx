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

async function loadTaStudentsData(courseId: number): Promise<StudentMemberItem[]> {
  const res = await getCourseMembers(courseId);
  return res.success && res.data ? res.data.map(toStudentMemberItem) : [];
}

export default function TaCourseStudentsPage() {
  const params = useParams();
  const courseId = params?.courseId ? Number(params.courseId) : 1;

  const [courseTitle, setCourseTitle] = useState<string>('Course Title');
  const [sequenceSubtitle, setSequenceSubtitle] = useState<string>('Sequence 465');
  const [students, setStudents] = useState<StudentMemberItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    getCourseById(courseId)
      .then((res) => {
        if (cancelled || !res.success || !res.data) return;
        setCourseTitle(res.data.title);
        setSequenceSubtitle(formatStudentsSequence(res.data));
      })
      .catch(() => undefined);
    loadTaStudentsData(courseId)
      .then((loaded) => {
        if (!cancelled) setStudents(loaded);
      })
      .catch(() => {
        if (!cancelled) setStudents([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [courseId]);

  return (
    <TeacherStudentsView
      rolePrefix="ta"
      courseId={courseId}
      courseTitle={courseTitle}
      sequenceSubtitle={sequenceSubtitle}
      students={students}
      loading={loading}
    />
  );
}
