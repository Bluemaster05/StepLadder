'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { useParams } from 'next/navigation';
import {
  getAssignments,
  type AssignmentResponseDto,
} from '@/lib/api/assignments.api';
import { getStepProgress } from '@/lib/api/steps.api';
import {
  StudentCourseView,
  formatDueDate,
  type StudentAssignmentItem,
} from '@/app/components/course';

export default function StudentCoursePage() {
  const params = useParams();
  const courseId = params?.courseId ? Number(params.courseId) : 1;

  const [assignments, setAssignments] = useState<StudentAssignmentItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  const loadStudentCourseData = useCallback(async () => {
    setLoading(true);

    try {
      const res = await getAssignments(courseId);
      if (res.success && res.data && res.data.length > 0) {
        const itemsWithProgress: StudentAssignmentItem[] = await Promise.all(
          res.data.map(async (assignment: AssignmentResponseDto) => {
            const dueDateText = formatDueDate(assignment.due_date);

            const rawAssignment = assignment as Record<string, unknown>;
            const isExplicitlyLocked =
              rawAssignment.isLocked === true ||
              rawAssignment.isOpen === false ||
              assignment.visableToStudents === false;

            let completedSteps = 0;
            let totalSteps = 0;
            let allStepsLocked = false;

            try {
              const progressRes = await getStepProgress(assignment.id);
              if (progressRes.success && progressRes.data) {
                totalSteps = progressRes.data.totalSteps ?? 0;
                const stepEntries = progressRes.data.steps ?? [];
                completedSteps = stepEntries.filter((s) => s.isComplete).length;
                if (stepEntries.length > 0 && stepEntries.every((s) => !s.isUnlocked)) {
                  allStepsLocked = true;
                }
              }
            } catch {
              // Ignore progress failure for unstarted/inaccessible steps
            }

            const isUpcoming = isExplicitlyLocked || allStepsLocked;
            let progressPercent = 0;
            let statusLabel = 'Not started';

            if (isUpcoming) {
              statusLabel = 'Upcoming';
              progressPercent = 0;
            } else if (totalSteps > 0) {
              progressPercent = Math.round((completedSteps / totalSteps) * 100);
              if (completedSteps === 0) {
                statusLabel = 'Not started';
              } else {
                statusLabel = `${progressPercent}% complete`;
              }
            } else {
              statusLabel = 'Not started';
              progressPercent = 0;
            }

            return {
              id: assignment.id,
              title: assignment.title,
              dueDateText,
              progressPercent,
              statusLabel,
              isUpcoming,
              visableToStudents: assignment.visableToStudents ?? false,
            };
          })
        );

        setAssignments(itemsWithProgress);
      } else {
        setAssignments([]);
      }
    } catch {
      setAssignments([]);
    } finally {
      setLoading(false);
    }
  }, [courseId]);

  useEffect(() => {
    loadStudentCourseData();
  }, [loadStudentCourseData]);

  return (
    <StudentCourseView
      courseId={courseId}
      courseTitle="Assignments"
      assignments={assignments}
      loading={loading}
    />
  );
}
