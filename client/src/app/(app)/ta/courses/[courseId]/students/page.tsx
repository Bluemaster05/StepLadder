'use client';

import { useEffect, useState, useCallback } from 'react';
import { useParams } from 'next/navigation';
import { getCourseById, getCourseMembers } from '@/lib/api/courses.api';
import {
  TeacherStudentsView,
  formatStudentsSequence,
  toStudentMemberItem,
  type StudentMemberItem,
} from '@/app/components/students';

export default function TaCourseStudentsPage() {
  const params = useParams();
  const courseId = params?.courseId ? Number(params.courseId) : 1;

  const [courseTitle, setCourseTitle] = useState<string>('Course Title');
  const [sequenceSubtitle, setSequenceSubtitle] = useState<string>('Sequence 465');
  const [students, setStudents] = useState<StudentMemberItem[]>([]);
  const [loading, setLoading] = useState(true);

  const loadTaStudentsData = useCallback(async () => {
    try {
      const courseRes = await getCourseById(courseId);
      if (courseRes.success && courseRes.data) {
        setCourseTitle(courseRes.data.title);
        setSequenceSubtitle(formatStudentsSequence(courseRes.data));
      }

      const membersRes = await getCourseMembers(courseId);
      if (membersRes.success && membersRes.data) {
        setStudents(membersRes.data.map(toStudentMemberItem));
      } else {
        setStudents([]);
      }
    } catch {
      setStudents([]);
    } finally {
      setLoading(false);
    }
  }, [courseId]);

  useEffect(() => {
    loadTaStudentsData();
  }, [loadTaStudentsData]);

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
