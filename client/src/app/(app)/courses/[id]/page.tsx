"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { getAssignments, AssignmentResponseDto } from "@/lib/api/assignments.api";
import { getStepProgress } from "@/lib/api/steps.api";
import styles from "./course.module.css";

interface AssignmentDisplayItem {
  id: number;
  title: string;
  dueDateText: string;
  progressPercent: number;
  statusLabel: string;
  isUpcoming: boolean;
}

export default function CourseAssignmentsPage() {
  const params = useParams();
  const courseId = params?.id ? Number(params.id) : 1;
  const [assignments, setAssignments] = useState<AssignmentDisplayItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadAssignments() {
      try {
        const res = await getAssignments(courseId);
        if (res.success && res.data && res.data.length > 0) {
          const itemsWithProgress: AssignmentDisplayItem[] = await Promise.all(
            res.data.map(async (assignment: AssignmentResponseDto) => {
              // Format due date if available, otherwise use required placeholder
              let dueDateText = "Due: {due date}";
              if (assignment.due_date) {
                try {
                  const dateObj = new Date(assignment.due_date);
                  if (!isNaN(dateObj.getTime())) {
                    const formatted = dateObj.toLocaleDateString("en-US", {
                      month: "short",
                      day: "numeric",
                      year: "numeric",
                    });
                    dueDateText = `Due: ${formatted}`;
                  }
                } catch {
                  dueDateText = "Due: {due date}";
                }
              }

              // Check locked/upcoming state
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
                // If progress fetch fails, fallback gracefully
              }

              const isUpcoming = isExplicitlyLocked || allStepsLocked;

              let progressPercent = 0;
              let statusLabel = "Not started";

              if (isUpcoming) {
                statusLabel = "Upcoming";
                progressPercent = 0;
              } else if (totalSteps > 0) {
                progressPercent = Math.round((completedSteps / totalSteps) * 100);
                if (completedSteps === 0) {
                  statusLabel = "Not started";
                } else {
                  statusLabel = `${progressPercent}% complete`;
                }
              } else {
                statusLabel = "Not started";
                progressPercent = 0;
              }

              return {
                id: assignment.id,
                title: assignment.title,
                dueDateText,
                progressPercent,
                statusLabel,
                isUpcoming,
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
    }

    loadAssignments();
  }, [courseId]);

  return (
    <div className={styles.courseContainer}>
      {/* Page Title with horizontal line spanning right across the content column */}
      <div className={styles.titleRow}>
        <h1 className={styles.title}>Assignments</h1>
        <div className={styles.titleLine} aria-hidden="true" />
      </div>

      {/* Assignment Cards List */}
      <div className={styles.assignmentsList}>
        {!loading && assignments.length === 0 ? (
          <div className={styles.emptyMessage}>No assignments yet</div>
        ) : (
          assignments.map((assignment) => (
            <Link
              key={assignment.id}
              href={`/assignments/${assignment.id}`}
              className={styles.assignmentCard}
            >
              {/* Left Column: Title and Due Date */}
              <div className={styles.assignmentInfo}>
                <span className={styles.assignmentTitle}>{assignment.title}</span>
                <span className={styles.dueDate}>{assignment.dueDateText}</span>
              </div>

              {/* Right Column: Progress Track & Status Label */}
              <div className={styles.progressGroup}>
                <div
                  className={styles.progressBarTrack}
                  role="progressbar"
                  aria-valuenow={assignment.progressPercent}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <div
                    className={styles.progressBarFill}
                    style={{ width: `${assignment.progressPercent}%` }}
                  />
                </div>
                <span className={styles.statusLabel}>{assignment.statusLabel}</span>
              </div>
            </Link>
          ))
        )}
      </div>
    </div>
  );
}
