'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { useParams } from 'next/navigation';
import { getCourseById, getCourses } from '@/lib/api/courses.api';
import {
  getAssignments,
  type AssignmentResponseDto,
} from '@/lib/api/assignments.api';
import { getSubmissions } from '@/lib/api/submissions.api';
import {
  TaCourseView,
  formatDueDate,
  formatSequenceSubtitle,
  type TaAssignmentItem,
} from '@/app/components/course';

export default function TaCoursePage() {
  const params = useParams();
  const courseId = params?.courseId ? Number(params.courseId) : 1;

  const [courseTitle, setCourseTitle] = useState<string>('Course Title');
  const [sequenceSubtitle, setSequenceSubtitle] = useState<string>('Sequence 465');
  const [needsGradingCount, setNeedsGradingCount] = useState<number>(0);
  const [assignments, setAssignments] = useState<TaAssignmentItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  const loadTaCourseData = useCallback(async () => {
    setLoading(true);

    try {
      // 1. Fetch Course details
      const courseRes = await getCourseById(courseId).catch(() => ({
        success: false,
        data: null,
      }));

      if (courseRes.success && courseRes.data) {
        setCourseTitle(courseRes.data.title);
        setSequenceSubtitle(formatSequenceSubtitle(courseRes.data));
      } else {
        const allCoursesRes = await getCourses().catch(() => ({
          success: false,
          data: null,
        }));
        if (allCoursesRes.success && allCoursesRes.data) {
          const found = allCoursesRes.data.find((c) => c.id === courseId);
          if (found) {
            setCourseTitle(found.title);
            setSequenceSubtitle(formatSequenceSubtitle(found));
          }
        }
      }

      // 2. Fetch Submissions (needs-grading count for TA)
      try {
        const subsRes = await getSubmissions();
        if (subsRes.success && subsRes.data) {
          const ungraded = subsRes.data.filter(
            (s) => s.grade === null || s.grade === undefined
          ).length;
          setNeedsGradingCount(ungraded);
        } else {
          setNeedsGradingCount(0);
        }
      } catch {
        setNeedsGradingCount(0);
      }

      // 3. Fetch Assignments (Targeted: no step progress required for TAs)
      try {
        const assignRes = await getAssignments(courseId);
        if (assignRes.success && assignRes.data) {
          const mappedAssignments: TaAssignmentItem[] = assignRes.data.map(
            (assignment: AssignmentResponseDto) => ({
              id: assignment.id,
              title: assignment.title,
              dueDateText: formatDueDate(assignment.due_date),
              visableToStudents: assignment.visableToStudents ?? false,
            })
          );
          setAssignments(mappedAssignments);
        } else {
          setAssignments([]);
        }
      } catch {
        setAssignments([]);
      }
    } finally {
      setLoading(false);
    }
  }, [courseId]);

  useEffect(() => {
    loadTaCourseData();
  }, [loadTaCourseData]);

  return (
    <TaCourseView
      courseId={courseId}
      courseTitle={courseTitle}
      sequenceSubtitle={sequenceSubtitle}
      needsGradingCount={needsGradingCount}
      assignments={assignments}
      loading={loading}
    />
  );
}
