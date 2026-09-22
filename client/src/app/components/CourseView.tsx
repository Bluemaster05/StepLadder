"use client";

import { useEffect, useState, useCallback, Suspense } from "react";
import Link from "next/link";
import { useParams, usePathname, useSearchParams } from "next/navigation";
import { getAssignments, updateAssignment, AssignmentResponseDto } from "@/lib/api/assignments.api";
import { getStepProgress } from "@/lib/api/steps.api";
import { getCourseById, getCourses, getCourseMembers, updateMember } from "@/lib/api/courses.api";
import { getSubmissions } from "@/lib/api/submissions.api";
import { getProfile } from "@/lib/api/auth.api";
import { CreateAssignmentModal } from "@/app/components/CreateAssignmentModal";
import styles from "@/app/(app)/courses/[id]/course.module.css";

interface AssignmentDisplayItem {
  id: number;
  title: string;
  dueDateText: string;
  progressPercent: number;
  statusLabel: string;
  isUpcoming: boolean;
  visableToStudents: boolean;
}

interface StudentMemberItem {
  id: number;
  name: string;
  role: "student" | "ta";
}

interface CourseViewProps {
  roleOverride?: "teacher" | "student" | "ta";
}

function CourseViewContent({ roleOverride }: CourseViewProps) {
  const params = useParams();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const courseId = params?.courseId
    ? Number(params.courseId)
    : params?.id
    ? Number(params.id)
    : 1;

  // Active role detection
  const currentRole =
    roleOverride ||
    (pathname.startsWith("/teacher")
      ? "teacher"
      : pathname.startsWith("/ta")
      ? "ta"
      : pathname.startsWith("/student")
      ? "student"
      : "student");

  // Course metadata
  const [courseTitle, setCourseTitle] = useState<string>("Course Title");
  const [sequenceSubtitle, setSequenceSubtitle] = useState<string>("Sequence 465 2026");
  const [isTeacher, setIsTeacher] = useState<boolean>(currentRole === "teacher");

  // Teacher dashboard data
  const [students, setStudents] = useState<StudentMemberItem[]>([]);
  const [needsGradingCount, setNeedsGradingCount] = useState<number>(0);

  // Assignments data
  const [assignments, setAssignments] = useState<AssignmentDisplayItem[]>([]);
  const [loading, setLoading] = useState(true);

  // Modal state
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [editingAssignmentId, setEditingAssignmentId] = useState<number | null>(null);
  const [publishingAssignmentId, setPublishingAssignmentId] = useState<number | null>(null);

  const handleTogglePublish = async (
    e: React.MouseEvent,
    assignmentId: number,
    currentPublished: boolean
  ) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      setPublishingAssignmentId(assignmentId);
      const nextState = !currentPublished;
      const res = await updateAssignment(assignmentId, {
        visableToStudents: nextState,
      });
      if (res.success && res.data) {
        setAssignments((prev) =>
          prev.map((a) =>
            a.id === assignmentId ? { ...a, visableToStudents: nextState } : a
          )
        );
      }
    } catch {
      // Handle error
    } finally {
      setPublishingAssignmentId(null);
    }
  };


  const loadAllCourseData = useCallback(async () => {
    // 1. Check user profile and role
    let userRole = "student";
    try {
      const profileRes = await getProfile();
      if (profileRes.success && profileRes.data) {
        userRole = (profileRes.data.role || "").toLowerCase();
      }
    } catch {}

    // 2. Load course details
    let currentCourseRole = "student";
    try {
      const courseRes = await getCourseById(courseId);
      if (courseRes.success && courseRes.data) {
        setCourseTitle(courseRes.data.title);
        const seq = courseRes.data.sequence_number
          ? `Sequence ${courseRes.data.sequence_number}`
          : "Sequence 465";
        const sem = courseRes.data.semester ? `${courseRes.data.semester} ` : "";
        const yr = courseRes.data.year ? `${courseRes.data.year}` : "2026";
        setSequenceSubtitle(`${seq} ${sem}${yr}`.trim());
        if (courseRes.data.role) {
          currentCourseRole = courseRes.data.role.toLowerCase();
        }
      } else {
        const allCoursesRes = await getCourses();
        if (allCoursesRes.success && allCoursesRes.data) {
          const found = allCoursesRes.data.find((c) => c.id === courseId);
          if (found) {
            setCourseTitle(found.title);
            const seq = found.sequence_number ? `Sequence ${found.sequence_number}` : "Sequence 465";
            const sem = found.semester ? `${found.semester} ` : "";
            const yr = found.year ? `${found.year}` : "2026";
            setSequenceSubtitle(`${seq} ${sem}${yr}`.trim());
            if (found.role) {
              currentCourseRole = found.role.toLowerCase();
            }
          }
        }
      }
    } catch {}

    // Check teacher role (support query param override or roleOverride)
    const paramRole = searchParams.get("role");
    const teacherStatus =
      roleOverride === "teacher"
        ? true
        : roleOverride === "student" || roleOverride === "ta"
        ? false
        : paramRole === "teacher"
        ? true
        : paramRole === "student"
        ? false
        : userRole === "teacher" || currentCourseRole === "teacher";
    setIsTeacher(teacherStatus);

    // 3. Load students & grading if teacher
    if (teacherStatus) {
      try {
        const membersRes = await getCourseMembers(courseId);
        if (membersRes.success && membersRes.data && membersRes.data.length > 0) {
          const memberItems: StudentMemberItem[] = membersRes.data.map((m) => {
            const email = m.user?.email || "";
            const handle = email.split("@")[0] || "Student";
            const formattedName = handle.charAt(0).toUpperCase() + handle.slice(1);
            const roleType =
              m.role === "TEACHING_ASSISTANT" ? "ta" : "student";
            return {
              id: m.id,
              name: formattedName,
              role: roleType,
            };
          });
          setStudents(memberItems);
        } else {
          setStudents([]);
        }
      } catch {
        setStudents([]);
      }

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
    }

    // 4. Load assignments for this course
    try {
      const res = await getAssignments(courseId);
      if (res.success && res.data && res.data.length > 0) {
        const itemsWithProgress: AssignmentDisplayItem[] = await Promise.all(
          res.data.map(async (assignment: AssignmentResponseDto) => {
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
            } catch {}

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
  }, [courseId, roleOverride, searchParams]);

  useEffect(() => {
    loadAllCourseData();
  }, [loadAllCourseData]);


  // ========================================================
  // 1. TEACHER VIEW
  // ========================================================
  if (isTeacher) {
    return (
      <div className={styles.courseContainer}>
        {/* Course Header with Title, horizontal line, and subtitle */}
        <div className={styles.titleWrapper}>
          <div className={styles.titleRow}>
            <h1 className={styles.title}>{courseTitle}</h1>
            <div className={styles.titleLine} aria-hidden="true" />
          </div>
          <p className={styles.courseSubtitle}>{sequenceSubtitle}</p>
        </div>

        {/* Top 3 Summary Cards Grid */}
        <div className={styles.teacherGrid}>
          {/* Card 1: Students Summary Card (clickable to view full student list) */}
          <Link
            href={`/teacher/courses/${courseId}/students`}
            className={`${styles.teacherCard} ${styles.studentsSummaryCard}`}
            aria-label="View and manage enrolled students"
          >
            <div className={styles.cardHeader}>
              <h2 className={styles.cardTitle}>Students</h2>
            </div>
            <div className={styles.summaryStatsRow}>
              <div className={styles.summaryStatItem}>
                <span className={styles.summaryStatNumber}>
                  {students.filter((s) => s.role === "student").length}
                </span>
                <span className={styles.summaryStatLabel}>enrolled students</span>
              </div>
              <div className={styles.summaryStatItem}>
                <span className={styles.summaryStatNumber}>
                  {students.filter((s) => s.role === "ta").length}
                </span>
                <span className={styles.summaryStatLabel}>TAs assigned</span>
              </div>
            </div>
            <div className={styles.summaryCardFooter}>
              <span>View &amp; manage roster</span>
              <span className={styles.summaryFooterArrow} aria-hidden="true">→</span>
            </div>
          </Link>

          {/* Card 2: Needs grading */}
          <div className={`${styles.teacherCard} ${styles.gradingCard}`}>
            <h2 className={styles.cardTitle}>Needs grading</h2>
            <div className={styles.gradingCount}>{needsGradingCount}</div>
          </div>

          {/* Card 3: Create assignment */}
          <div className={`${styles.teacherCard} ${styles.createAssignmentCard}`}>
            <h2 className={styles.cardTitle}>Create assignment</h2>
            <button
              type="button"
              className={styles.createAssignmentSquare}
              aria-label="Create new assignment"
              onClick={() => {
                setEditingAssignmentId(null);
                setIsCreateModalOpen(true);
              }}
            >
              <svg
                width="32"
                height="32"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <line x1="12" y1="5" x2="12" y2="19" />
                <line x1="5" y1="12" x2="19" y2="12" />
              </svg>
            </button>
          </div>
        </div>

        {/* Assignments Section */}
        <h2 className={styles.assignmentsHeading}>Assignments</h2>
        <div className={styles.assignmentsList}>
          {!loading && assignments.length === 0 ? (
            <div className={styles.emptyMessage}>No assignments yet</div>
          ) : (
            assignments.map((assignment) => (
              <Link
                key={assignment.id}
                href={`/${currentRole}/courses/${courseId}/assignments/${assignment.id}`}
                className={styles.assignmentCard}
              >
                <div className={styles.assignmentInfo}>
                  <span className={styles.assignmentTitle}>{assignment.title}</span>
                  <span className={styles.dueDate}>{assignment.dueDateText}</span>
                </div>

                <div className={styles.assignmentActions}>
                  <button
                    type="button"
                    className={`${styles.publishBtn} ${
                      assignment.visableToStudents ? styles.publishBtnPublished : ""
                    }`}
                    onClick={(e) =>
                      handleTogglePublish(e, assignment.id, assignment.visableToStudents)
                    }
                    disabled={publishingAssignmentId === assignment.id}
                    title={
                      assignment.visableToStudents
                        ? "Assignment is published to students (click to unpublish)"
                        : "Assignment is not published (click to publish)"
                    }
                  >
                    {assignment.visableToStudents ? (
                      <svg
                        width="13"
                        height="13"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                    ) : (
                      <svg
                        width="13"
                        height="13"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <circle cx="12" cy="12" r="10" />
                        <line x1="4.93" y1="4.93" x2="19.07" y2="19.07" />
                      </svg>
                    )}
                    <span>
                      {publishingAssignmentId === assignment.id
                        ? "Updating..."
                        : assignment.visableToStudents
                        ? "Published"
                        : "Not Published"}
                    </span>
                  </button>

                  <button
                    type="button"
                    className={styles.editIconButton}
                    aria-label={`Edit ${assignment.title}`}
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setEditingAssignmentId(assignment.id);
                      setIsCreateModalOpen(true);
                    }}
                    title="Modify assignment"
                  >
                    <svg
                      width="20"
                      height="20"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.75"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                      <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                    </svg>
                  </button>
                </div>
              </Link>
            ))
          )}

          {/* Bottom Full-Width Create Assignment Bar */}
          <button
            type="button"
            className={styles.bottomAddCard}
            aria-label="Add new assignment"
            onClick={() => {
              setEditingAssignmentId(null);
              setIsCreateModalOpen(true);
            }}
            title="Create assignment"
          >
            <svg
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
          </button>
        </div>

        {/* Create / Edit Assignment Pop-up Modal */}
        <CreateAssignmentModal
          isOpen={isCreateModalOpen}
          onClose={() => {
            setIsCreateModalOpen(false);
            setEditingAssignmentId(null);
          }}
          courseId={courseId}
          assignmentId={editingAssignmentId}
          onAssignmentCreated={loadAllCourseData}
        />
      </div>
    );
  }

  // ========================================================
  // 2. STUDENT VIEW
  // ========================================================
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
              href={`/${currentRole}/courses/${courseId}/assignments/${assignment.id}`}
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

export function CourseView(props: CourseViewProps) {
  return (
    <Suspense fallback={null}>
      <CourseViewContent {...props} />
    </Suspense>
  );
}
