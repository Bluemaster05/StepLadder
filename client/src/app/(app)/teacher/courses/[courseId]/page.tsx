'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import {
  getCourseById,
  getCourses,
  getCourseMembers,
  type CourseResponseDto,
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
import { EditCourseModalContainer } from './EditCourseModalContainer';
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

interface TeacherCourse {
  labels: CourseHeaderLabels;
  /** Null when only the course list could be read */
  details: CourseResponseDto | null;
}

interface TeacherCourseData {
  assignments: TeacherAssignmentItem[];
  stats: TeacherCourseStats;
}

async function loadTeacherCourse(courseId: number): Promise<TeacherCourse | null> {
  const courseRes = await getCourseById(courseId).catch(() => null);
  if (courseRes?.success && courseRes.data) {
    return { labels: toCourseHeaderLabels(courseRes.data), details: courseRes.data };
  }
  const allCoursesRes = await getCourses().catch(() => null);
  const found = allCoursesRes?.success ? allCoursesRes.data?.find((c) => c.id === courseId) : undefined;
  return found ? { labels: toCourseHeaderLabels(found), details: null } : null;
}

async function loadTeacherCourseData(courseId: number, teacherId: number | null): Promise<TeacherCourseData> {
  // Fetch Course Members (students & TAs)
  let enrolledCount = 0;
  let taCount = 0;
  // Current members and the teacher; removed students' work isn't counted as needing grading
  let authorIds: Set<number> | null = null;
  try {
    const membersRes = await getCourseMembers(courseId);
    if (membersRes.success && membersRes.data) {
      authorIds = memberIdSet(membersRes.data, teacherId);
      enrolledCount = membersRes.data.filter((m) => m.role === 'STUDENT').length;
      taCount = membersRes.data.filter((m) => m.role === 'TEACHING_ASSISTANT').length;
    }
  } catch {
    // Leave counts at 0 on error
  }

  // Fetch Assignments & Steps for course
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

  // Fetch Submissions (accurate needs-grading count for this course)
  let ungradedCount = 0;
  try {
    const subsRes = await getSubmissions();
    if (subsRes.success && subsRes.data) {
      ungradedCount = calculateCourseNeedsGradingCount(subsRes.data, courseStepIds, authorIds);
    }
  } catch {
    // Leave ungraded count at 0 on error
  }

  return {
    assignments: sortByDueDate(mappedAssignments),
    stats: {
      enrolledStudentsCount: enrolledCount,
      taCount,
      needsGradingCount: ungradedCount,
    },
  };
}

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
  // Changing it loads the course again
  const [reloadKey, setReloadKey] = useState(0);
  // The course as loaded, for the edit window; null until it loads
  const [courseDetails, setCourseDetails] = useState<CourseResponseDto | null>(null);
  const [isEditModalOpen, setIsEditModalOpen] = useState<boolean>(false);

  // Create assignment modal
  const [isCreateModalOpen, setIsCreateModalOpen] = useState<boolean>(false);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      const loadedCourse = await loadTeacherCourse(courseId);
      if (cancelled) return;
      if (loadedCourse) {
        setCourse(loadedCourse.labels);
        if (loadedCourse.details) setCourseDetails(loadedCourse.details);
      }
      const loaded = await loadTeacherCourseData(courseId, loadedCourse?.details?.teacher_id ?? null);
      if (cancelled) return;
      setAssignments(loaded.assignments);
      setStats(loaded.stats);
    }
    load()
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [courseId, reloadKey]);

  const handleAssignmentCreated = () => {
    setLoading(true);
    setReloadKey((key) => key + 1);
  };

  const handleCourseUpdated = (updated: CourseResponseDto) => {
    setCourseDetails(updated);
    setCourse(toCourseHeaderLabels(updated));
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
        archived={Boolean(courseDetails?.archivedAt)}
        onOpenCreate={() => setIsCreateModalOpen(true)}
        onOpenEdit={() => setIsEditModalOpen(true)}
      />

      <EditCourseModalContainer
        isOpen={isEditModalOpen}
        onClose={() => setIsEditModalOpen(false)}
        course={courseDetails}
        onCourseUpdated={handleCourseUpdated}
      />

      <CreateAssignmentModalContainer
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        courseId={courseId}
        assignmentId={null}
        onAssignmentCreated={handleAssignmentCreated}
      />
    </>
  );
}
