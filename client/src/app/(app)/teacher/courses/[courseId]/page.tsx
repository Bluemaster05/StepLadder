'use client';

import { useEffect, useState, useCallback } from 'react';
import { useParams } from 'next/navigation';
import {
  getCourseById,
  getCourses,
  getCourseMembers,
  setCourseArchived,
} from '@/lib/api/courses.api';
import {
  getAssignments,
  type AssignmentResponseDto,
} from '@/lib/api/assignments.api';
import { getSubmissions } from '@/lib/api/submissions.api';
import { getSteps } from '@/lib/api/steps.api';
import { sortByDueDate } from '@/app/components/dashboard';
import { useToday } from '@/lib/hooks/useToday';
import { CreateAssignmentModalContainer } from './CreateAssignmentModalContainer';
import {
  TeacherCourseView,
  formatDueDate,
  EMPTY_COURSE_LABELS,
  toCourseHeaderLabels,
  type CourseHeaderLabels,
  calculateCourseNeedsGradingCount,
  type TeacherAssignmentItem,
  type TeacherCourseStats,
} from '@/app/components/course';
import { memberIdSet } from '@/app/components/assignment-grader/types';

export default function TeacherCoursePage() {
  const params = useParams();
  const courseId = params?.courseId ? Number(params.courseId) : 1;
  const today = useToday();

  const [course, setCourse] = useState<CourseHeaderLabels>(EMPTY_COURSE_LABELS);
  const [stats, setStats] = useState<TeacherCourseStats>({
    enrolledStudentsCount: 0,
    taCount: 0,
    needsGradingCount: 0,
  });
  const [assignments, setAssignments] = useState<TeacherAssignmentItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [archived, setArchived] = useState<boolean>(false);
  const [archiveBusy, setArchiveBusy] = useState<boolean>(false);

  // Create assignment modal
  const [isCreateModalOpen, setIsCreateModalOpen] = useState<boolean>(false);

  const loadTeacherCourseData = useCallback(async () => {
    setLoading(true);

    try {
      // 1. Fetch Course details
      const courseRes = await getCourseById(courseId).catch(() => ({
        success: false,
        data: null,
      }));

      if (courseRes.success && courseRes.data) {
        setCourse(toCourseHeaderLabels(courseRes.data));
        setArchived(Boolean(courseRes.data.archivedAt));
      } else {
        const allCoursesRes = await getCourses().catch(() => ({
          success: false,
          data: null,
        }));
        if (allCoursesRes.success && allCoursesRes.data) {
          const found = allCoursesRes.data.find((c) => c.id === courseId);
          if (found) {
            setCourse(toCourseHeaderLabels(found));
          }
        }
      }

      // 2. Fetch Course Members (students & TAs)
      let enrolledCount = 0;
      let taCount = 0;
      // Current members and the teacher; removed students' work isn't counted as needing grading
      let authorIds: Set<number> | null = null;
      try {
        const membersRes = await getCourseMembers(courseId);
        if (membersRes.success && membersRes.data) {
          authorIds = memberIdSet(membersRes.data, courseRes.success ? courseRes.data?.teacher_id : null);
          enrolledCount = membersRes.data.filter((m) => m.role === 'STUDENT').length;
          taCount = membersRes.data.filter((m) => m.role === 'TEACHING_ASSISTANT').length;
        }
      } catch {
        // Leave counts at 0 on error
      }

      // 3. Fetch Assignments & Steps for course
      let mappedAssignments: TeacherAssignmentItem[] = [];
      const courseStepIds = new Set<number>();
      try {
        const assignRes = await getAssignments(courseId);
        if (assignRes.success && assignRes.data) {
          mappedAssignments = assignRes.data.map(
            (assignment: AssignmentResponseDto) => ({
              id: assignment.id,
              title: assignment.title,
              dueDateText: formatDueDate(assignment.due_date),
              dueDate: assignment.due_date ?? null,
              visableToStudents: assignment.visableToStudents ?? false,
            })
          );

          // Get steps for all assignments to accurately identify this course's steps
          const stepResults = await Promise.all(
            assignRes.data.map((a) => getSteps(a.id))
          );
          stepResults.forEach((sRes) => {
            if (sRes.success && sRes.data) {
              sRes.data.forEach((st) => courseStepIds.add(st.id));
            }
          });
        }
      } catch {
        mappedAssignments = [];
      }
      setAssignments(sortByDueDate(mappedAssignments));

      // 4. Fetch Submissions (accurate needs-grading count for this course)
      let ungradedCount = 0;
      try {
        const subsRes = await getSubmissions();
        if (subsRes.success && subsRes.data) {
          ungradedCount = calculateCourseNeedsGradingCount(subsRes.data, courseStepIds, authorIds);
        }
      } catch {
        // Leave ungraded count at 0 on error
      }

      setStats({
        enrolledStudentsCount: enrolledCount,
        taCount,
        needsGradingCount: ungradedCount,
      });
    } finally {
      setLoading(false);
    }
  }, [courseId]);

  useEffect(() => {
    loadTeacherCourseData();
  }, [loadTeacherCourseData]);

  const handleToggleArchived = async () => {
    const archive = !archived;
    if (
      archive &&
      !window.confirm(
        'Archive this course? It will be hidden from course lists for you, your TAs and your students. Nothing is deleted, and you can unarchive it from Archived courses.'
      )
    ) {
      return;
    }
    setArchiveBusy(true);
    try {
      const res = await setCourseArchived(courseId, archive);
      if (res.success && res.data) {
        setArchived(Boolean(res.data.archivedAt));
        // Refreshes the course list in the sidebar
        window.dispatchEvent(new Event('courses-updated'));
      } else {
        window.alert(res.error?.message ?? 'Could not update the course');
      }
    } finally {
      setArchiveBusy(false);
    }
  };

  return (
    <>
      <TeacherCourseView
        courseId={courseId}
        course={course}
        stats={stats}
        today={today}
        assignments={assignments}
        loading={loading}
        archived={archived}
        archiveBusy={archiveBusy}
        onOpenCreate={() => setIsCreateModalOpen(true)}
        onToggleArchived={handleToggleArchived}
      />

      <CreateAssignmentModalContainer
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        courseId={courseId}
        assignmentId={null}
        onAssignmentCreated={loadTeacherCourseData}
      />
    </>
  );
}
