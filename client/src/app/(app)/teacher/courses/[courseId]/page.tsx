'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import {
  getCourseById,
  getCourses,
  getCourseMemberCounts,
  setCourseArchived,
  type CourseResponseDto,
} from '@/lib/api/courses.api';
import { getAssignments } from '@/lib/api/assignments.api';
import { getGraderQueueCounts } from '@/lib/api/grader-queue.api';
import { sortByDueDate } from '@/app/components/dashboard';
import { useCourseMute } from '@/lib/hooks/useCourseMute';
import { useToday } from '@/lib/hooks/useToday';
import { CreateAssignmentModalContainer } from './CreateAssignmentModalContainer';
import { EditCourseModalContainer } from './EditCourseModalContainer';
import {
  TeacherCourseView,
  formatDueDate,
  EMPTY_COURSE_LABELS,
  toCourseHeaderLabels,
  type CourseHeaderLabels,
  type TeacherAssignmentItem,
  type TeacherCourseStats,
} from '@/app/components/course';
import { isAssignmentClosed, opensAt } from '@/app/components/assignment/types';
import { loadErrorMessage, required } from '@/lib/api/required';
import { actionErrors } from '@/lib/notifications';

const unarchiveError = actionErrors('course-unarchive');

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

async function loadTeacherCourseData(courseId: number): Promise<TeacherCourseData> {
  const [assignmentsRes, membersRes, countsRes] = await Promise.all([
    getAssignments(courseId),
    getCourseMemberCounts(courseId),
    getGraderQueueCounts({ courseId }),
  ]);
  const assignments = required(assignmentsRes).map((assignment): TeacherAssignmentItem => ({
    id: assignment.id,
    title: assignment.title,
    dueDateText: formatDueDate(assignment.due_date),
    dueDate: assignment.due_date ?? null,
    isClosed: isAssignmentClosed(assignment),
    opensAt: opensAt(assignment),
    visableToStudents: assignment.visableToStudents ?? false,
  }));

  return {
    assignments: sortByDueDate(assignments),
    stats: {
      // Without these the page still works; their numbers show as a dash
      enrolledStudentsCount: membersRes.success ? membersRes.data.students : null,
      taCount: membersRes.success ? membersRes.data.teachingAssistants : null,
      needsGradingCount: countsRes.success ? countsRes.data.needsGrading : null,
    },
  };
}

export default function TeacherCoursePage() {
  const params = useParams();
  const courseId = params?.courseId ? Number(params.courseId) : 1;
  const today = useToday();
  const mute = useCourseMute(courseId);

  const [course, setCourse] = useState<CourseHeaderLabels>(EMPTY_COURSE_LABELS);
  const [stats, setStats] = useState<TeacherCourseStats>({
    enrolledStudentsCount: null,
    taCount: null,
    needsGradingCount: null,
  });
  const [assignments, setAssignments] = useState<TeacherAssignmentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  // Changing it loads the course again
  const [reloadKey, setReloadKey] = useState(0);
  // The course as loaded, for the edit window; null until it loads
  const [courseDetails, setCourseDetails] = useState<CourseResponseDto | null>(null);
  const [isEditModalOpen, setIsEditModalOpen] = useState<boolean>(false);
  const [unarchiving, setUnarchiving] = useState<boolean>(false);

  // Create assignment modal
  const [isCreateModalOpen, setIsCreateModalOpen] = useState<boolean>(false);

  useEffect(() => {
    let cancelled = false;
    // Separate, so the header shows without waiting for the counts
    loadTeacherCourse(courseId).then((loaded) => {
      if (cancelled || !loaded) return;
      setCourse(loaded.labels);
      if (loaded.details) setCourseDetails(loaded.details);
    });
    loadTeacherCourseData(courseId)
      .then((loaded) => {
        if (cancelled) return;
        setAssignments(loaded.assignments);
        setStats(loaded.stats);
        setLoadError(null);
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

  const handleAssignmentCreated = () => {
    setLoading(true);
    setReloadKey((key) => key + 1);
  };

  const handleCourseUpdated = (updated: CourseResponseDto) => {
    setCourseDetails(updated);
    setCourse(toCourseHeaderLabels(updated));
  };

  const handleUnarchive = async () => {
    unarchiveError.clear();
    setUnarchiving(true);
    try {
      const res = await setCourseArchived(courseId, false);
      if (!res.success || !res.data) {
        unarchiveError.show(res.error?.message ?? 'Could not unarchive course.');
        return;
      }
      window.dispatchEvent(new Event('courses-updated'));
      handleCourseUpdated(res.data);
    } catch (err) {
      unarchiveError.show(loadErrorMessage(err));
    } finally {
      setUnarchiving(false);
    }
  };

  const archived = Boolean(courseDetails?.archivedAt);

  return (
    <>
      <TeacherCourseView
        courseId={courseId}
        course={course}
        stats={stats}
        today={today}
        mute={mute}
        assignments={assignments}
        loading={loading}
        loadError={loadError}
        onRetry={handleRetry}
        archived={archived}
        unarchiving={unarchiving}
        onUnarchive={() => void handleUnarchive()}
        onOpenCreate={() => {
          if (!archived) setIsCreateModalOpen(true);
        }}
        onOpenEdit={() => setIsEditModalOpen(true)}
      />

      <EditCourseModalContainer
        isOpen={isEditModalOpen}
        onClose={() => setIsEditModalOpen(false)}
        course={courseDetails}
        onCourseUpdated={handleCourseUpdated}
      />

      {!archived && (
        <CreateAssignmentModalContainer
          isOpen={isCreateModalOpen}
          onClose={() => setIsCreateModalOpen(false)}
          courseId={courseId}
          assignmentId={null}
          onAssignmentCreated={handleAssignmentCreated}
        />
      )}
    </>
  );
}
