'use client';

import React, { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { getCourseById, getCourses, type CourseResponseDto } from '@/lib/api/courses.api';
import {
  getAssignments,
  getMyProgress,
  type AssignmentResponseDto,
} from '@/lib/api/assignments.api';
import { sortByDueDate } from '@/app/components/dashboard';
import { shortDate } from '@/app/components/dashboard/types';
import { useCourseMute } from '@/lib/hooks/useCourseMute';
import { useToday } from '@/lib/hooks/useToday';
import {
  EMPTY_COURSE_LABELS,
  StudentCourseView,
  formatDueDate,
  toCourseHeaderLabels,
  type CourseHeaderLabels,
  type StudentAssignmentItem,
} from '@/app/components/course';
import { isAssignmentClosed, opensAt } from '@/app/components/assignment/types';
import { loadErrorMessage, required } from '@/lib/api/required';

interface StudentCourse {
  labels: CourseHeaderLabels;
  details: CourseResponseDto | null;
}

async function loadStudentCourse(courseId: number): Promise<StudentCourse | null> {
  const courseRes = await getCourseById(courseId).catch(() => null);
  if (courseRes?.success && courseRes.data) {
    return { labels: toCourseHeaderLabels(courseRes.data), details: courseRes.data };
  }
  const res = await getCourses().catch(() => null);
  const found = res?.success ? res.data.find((c) => c.id === courseId) : undefined;
  return found ? { labels: toCourseHeaderLabels(found), details: found } : null;
}

async function loadStudentCourseData(courseId: number): Promise<StudentAssignmentItem[]> {
  const [res, progressRes] = await Promise.all([getAssignments(courseId), getMyProgress(courseId)]);

  const progressById = new Map(required(progressRes).items.map((item) => [item.assignmentId, item]));
  return sortByDueDate(
    required(res).map((assignment: AssignmentResponseDto): StudentAssignmentItem => {
      const progress = progressById.get(assignment.id);
      const openDate = opensAt(assignment);
      const isStarted = Boolean(progress?.isStarted);
      // Nothing to do in an assignment with no steps, so it counts as complete here too
      const progressPercent = progress?.isComplete ? 100 : (progress?.progressPercent ?? 0);
      let statusLabel = 'Not started';
      if (openDate) statusLabel = `Opens ${shortDate(new Date(openDate))}`;
      else if (isStarted) statusLabel = 'In progress';

      const effectiveDueDate = progress?.dueDateOverride?.dueDate ?? assignment.due_date ?? null;

      return {
        id: assignment.id,
        title: assignment.title,
        dueDateText: formatDueDate(effectiveDueDate),
        dueDate: effectiveDueDate,
        isClosed: isAssignmentClosed(assignment),
        progressPercent,
        isStarted,
        statusLabel,
        opensAt: openDate,
        visableToStudents: assignment.visableToStudents ?? false,
      };
    })
  );
}

export default function StudentCoursePage() {
  const params = useParams();
  const courseId = params?.courseId ? Number(params.courseId) : 1;
  const today = useToday();
  const mute = useCourseMute(courseId);

  const [course, setCourse] = useState<CourseHeaderLabels>(EMPTY_COURSE_LABELS);
  const [archived, setArchived] = useState(false);
  const [assignments, setAssignments] = useState<StudentAssignmentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  // Changing it loads the page again
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    // Separate, so the header shows without waiting for every assignment's progress
    loadStudentCourse(courseId).then((loaded) => {
      if (!cancelled && loaded) {
        setCourse(loaded.labels);
        setArchived(Boolean(loaded.details?.archivedAt));
      }
    });
    loadStudentCourseData(courseId)
      .then((loaded) => {
        if (!cancelled) setAssignments(loaded);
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
    <StudentCourseView
      courseId={courseId}
      course={course}
      assignments={assignments}
      loading={loading}
      loadError={loadError}
      onRetry={handleRetry}
      today={today}
      mute={mute}
      archived={archived}
    />
  );
}
