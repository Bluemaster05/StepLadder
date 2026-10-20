"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import type { StepResponseDto } from "@/lib/api/steps.api";
import type { AssignmentResponseDto } from "@/lib/api/assignments.api";
import type { CourseResponseDto } from "@/lib/api/courses.api";
import type { SubmissionResponseDto } from "@/lib/api/submissions.api";
import { SubmissionContentDisplay } from "./SubmissionContentDisplay";
import { HtmlViewer } from "@/app/components/html-viewer";
import {
  GRADING_STATUS_LABELS,
  GradingTimelineDetails,
  isAutogradeActive,
  type GradingTimeline,
} from "@/app/components/grading-status";
import {
  isSubmissionGraded,
  timelineFromSubmission,
  type GradeDraft,
  type GradingFilterTab,
  type GradingRolePrefix,
  type StudentInfo,
  type StudentSubmissionGroup,
} from "./types";
import styles from "./StepGradingView.module.css";

export interface StepGradingViewProps {
  rolePrefix: GradingRolePrefix;
  courseId: number;
  assignmentId: number;
  course: CourseResponseDto | null;
  assignment: AssignmentResponseDto | null;
  step: StepResponseDto | null;
  loading: boolean;
  studentGroups: StudentSubmissionGroup[];
  studentMap?: Map<number, StudentInfo>;
  gradeDrafts: Record<number, GradeDraft>;
  savingSubIds: Set<number>;
  saveSuccessIds: Set<number>;
  /** Live grading status of submissions being autograded, keyed by submission id. */
  gradingTimelines: Record<number, GradingTimeline>;
  gradingClockOffsetMs: number;
  regradingSubIds: Set<number>;
  regradeErrors: Record<number, string>;
  onDraftChange: (subId: number, field: "grade" | "feedback", value: string) => void;
  onSaveGrade: (subId: number) => void;
  onCheckoff?: (subId: number) => void;
  onRegrade: (subId: number) => void;
  /** Link to this step's grading runs (autograded steps). */
  gradingRunsHref?: string;
}

function getGraderDisplayName(
  sub: SubmissionResponseDto,
  studentMap?: Map<number, StudentInfo>,
  courseTeacherId?: number | null
): string {
  if (sub.gradedBy) {
    const studentInfo = studentMap?.get(sub.gradedBy.id);
    if (studentInfo?.name) {
      return studentInfo.name;
    }
    if (sub.gradedBy.email) {
      const handle = sub.gradedBy.email.split("@")[0] || "Instructor";
      return handle.charAt(0).toUpperCase() + handle.slice(1);
    }
  }
  if (courseTeacherId && studentMap?.has(courseTeacherId)) {
    return studentMap.get(courseTeacherId)!.name;
  }
  return "Instructor";
}

export function StepGradingView({
  rolePrefix,
  courseId,
  assignmentId,
  course,
  assignment,
  step,
  loading,
  studentGroups,
  studentMap,
  gradeDrafts,
  savingSubIds,
  saveSuccessIds,
  gradingTimelines,
  gradingClockOffsetMs,
  regradingSubIds,
  regradeErrors,
  onDraftChange,
  onSaveGrade,
  onCheckoff,
  onRegrade,
  gradingRunsHref,
}: StepGradingViewProps) {
  const [filterTab, setFilterTab] = useState<GradingFilterTab>("needs-grading");
  const [expandedHistoryUserIds, setExpandedHistoryUserIds] = useState<Set<number>>(new Set());

  const isNoManualGrading =
    step?.gradingType?.type === "AUTOGRADE" || step?.gradingType?.type === "NONE";

  // Filtered student groups based on status tabs
  const filteredGroups = useMemo(() => {
    return studentGroups.filter((g) => {
      const latest = g.latestSubmission;
      const isGraded = isSubmissionGraded(latest);

      if (filterTab === "needs-grading" && isGraded) return false;
      if (filterTab === "graded" && !isGraded) return false;

      return true;
    });
  }, [studentGroups, filterTab]);

  // Metrics
  const gradedCount = useMemo(
    () =>
      studentGroups.filter((g) => isSubmissionGraded(g.latestSubmission)).length,
    [studentGroups]
  );
  const needsGradingCount = studentGroups.length - gradedCount;

  // Toggle history accordion
  const toggleHistory = (userId: number) => {
    setExpandedHistoryUserIds((prev) => {
      const next = new Set(prev);
      if (next.has(userId)) next.delete(userId);
      else next.add(userId);
      return next;
    });
  };

  const stepOrder = step?.order ?? 1;
  const stepTitle = `Step ${stepOrder}`;
  const stepPoints = step?.points ?? 10;
  const assignmentTitle = assignment?.title || "Assignment";
  const courseTitle = course?.title || "Course";

  return (
    <div className={styles.container}>
      {/* Back Link to Assignment */}
      <Link
        href={`/${rolePrefix}/courses/${course?.id ?? courseId}/assignments/${assignment?.id ?? assignmentId}`}
        className={styles.backLink}
        aria-label="Back to assignment"
      >
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <line x1="19" y1="12" x2="5" y2="12" />
          <polyline points="12 19 5 12 12 5" />
        </svg>
        <span>Back to {assignmentTitle}</span>
      </Link>

      {/* Header with Title and Horizontal Line */}
      <div className={styles.titleWrapper}>
        <div className={styles.titleRow}>
          <h1 className={styles.title}>
            Grading — {stepTitle}
          </h1>
          <div className={styles.titleLine} aria-hidden="true" />
        </div>
        <div className={styles.subtitleRow}>
          <p className={styles.subtitle}>
            {courseTitle} &gt; {assignmentTitle} &gt; Step {stepOrder}
          </p>
          <div className={styles.subtitleActions}>
            {gradingRunsHref && (
              <Link href={gradingRunsHref} className={styles.gradingRunsLink}>
                Grading runs for this step
              </Link>
            )}
            <span className={styles.stepWorthBadge}>
              Worth: {stepPoints} pts
            </span>
          </div>
        </div>
      </div>

      {/* Toolbar: Filter Tabs */}
      <div className={styles.toolbar}>
        <div className={styles.filterTabs}>
          <button
            type="button"
            className={`${styles.tabBtn} ${
              filterTab === "needs-grading" ? styles.tabBtnActive : ""
            }`}
            onClick={() => setFilterTab("needs-grading")}
          >
            Needs Grading ({needsGradingCount})
          </button>
          <button
            type="button"
            className={`${styles.tabBtn} ${
              filterTab === "graded" ? styles.tabBtnActive : ""
            }`}
            onClick={() => setFilterTab("graded")}
          >
            Graded ({gradedCount})
          </button>
        </div>
      </div>

      {/* Submissions List */}
      {loading ? (
        <div className={styles.loadingState}>Loading submissions...</div>
      ) : filteredGroups.length === 0 ? (
        <div className={styles.emptyState}>
          No submissions found in &apos;{filterTab === "needs-grading" ? "Needs Grading" : "Graded"}&apos; category.
        </div>
      ) : (
        <div className={styles.submissionsList}>
          {filteredGroups.map((group) => {
            const latestSub = group.latestSubmission;
            const isGraded =
              latestSub.grade !== undefined && latestSub.grade !== null;
            const isSaving = savingSubIds.has(latestSub.id);
            const isSaved = saveSuccessIds.has(latestSub.id);
            const isHistoryExpanded = expandedHistoryUserIds.has(group.studentUserId);
            // Polled status is fresher than the loaded submission while a job is running
            const timeline =
              gradingTimelines[latestSub.id] ?? timelineFromSubmission(latestSub);
            const isAutograding = isAutogradeActive(timeline.status);
            const showTimeline = timeline.queuedAt !== null || timeline.status === "ERROR";

            const draft = gradeDrafts[latestSub.id] || {
              grade: isGraded ? String(latestSub.grade) : "",
              feedback: latestSub.feedbackHtml || "",
            };

            const parsedDraftGrade = draft.grade.trim() === "" ? NaN : Number(draft.grade);
            const isScoreChanged = !isNaN(parsedDraftGrade) && parsedDraftGrade !== latestSub.grade;
            const isSaveDisabled = isSaving || isAutograding || (isGraded && !isScoreChanged);

            const submittedDate = latestSub.createdAt
              ? new Date(latestSub.createdAt).toLocaleString("en-US", {
                month: "short",
                day: "numeric",
                year: "numeric",
                hour: "numeric",
                minute: "2-digit",
              })
              : "Submitted";

            return (
              <div key={group.studentUserId} className={styles.submissionCard}>
                {/* Card Header */}
                <div className={styles.cardHeader}>
                  <div className={styles.studentMeta}>
                    <span className={styles.studentName}>
                      {group.studentName}
                    </span>
                    <span className={styles.studentEmail}>
                      {group.studentEmail}
                    </span>
                  </div>

                  <div className={styles.headerBadges}>
                    <span className={styles.attemptBadge}>
                      Attempt {latestSub.solution?.attempts ?? 1}
                      {step?.max_attempts ? ` of ${step.max_attempts}` : ""}
                    </span>

                    {isGraded ? (
                      <span className={styles.gradedBadge}>
                        Graded: {latestSub.grade} / {stepPoints} pts
                      </span>
                    ) : timeline.status === "ERROR" ? (
                      <span className={styles.gradingFailedBadge}>
                        {GRADING_STATUS_LABELS.ERROR}
                      </span>
                    ) : isAutograding ? (
                      <span className={styles.autogradingBadge}>
                        {GRADING_STATUS_LABELS[timeline.status]}
                      </span>
                    ) : (
                      <span className={styles.needsGradingBadge}>
                        Needs Grading
                      </span>
                    )}

                    <span className={styles.submissionTime}>
                      {submittedDate}
                    </span>
                  </div>
                </div>

                {showTimeline && (
                  <div className={styles.gradingTimelineSection}>
                    <GradingTimelineDetails
                      timeline={timeline}
                      clockOffsetMs={gradingClockOffsetMs}
                      audience="staff"
                      onRegrade={
                        timeline.status === "ERROR" ? () => onRegrade(latestSub.id) : undefined
                      }
                      isRegrading={regradingSubIds.has(latestSub.id)}
                      regradeError={regradeErrors[latestSub.id] ?? null}
                    />
                  </div>
                )}

                {/* Submitted Content Preview */}
                <div className={styles.contentSection}>
                  <span className={styles.contentLabel}>Submitted Content:</span>
                  <SubmissionContentDisplay
                    content={latestSub.content}
                    submissionId={latestSub.id}
                  />
                </div>

                {/* Grading Area */}
                {isNoManualGrading && isGraded ? (
                  <div className={styles.autogradedResultSummary}>
                    <div className={styles.resultScoreRow}>
                      <span className={styles.resultScoreLabel}>Score:</span>
                      <span className={styles.resultScoreValue}>
                        <strong>{latestSub.grade ?? 0}</strong> / {stepPoints} pts
                      </span>
                    </div>
                    {latestSub.feedbackHtml && (
                      <div className={styles.readOnlyFeedbackBox}>
                        <span className={styles.readOnlyFeedbackLabel}>Feedback / Autograder Output:</span>
                        <div className={styles.readOnlyFeedbackContent}>
                          <HtmlViewer html={latestSub.feedbackHtml} />
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  /* Inline Grading Form */
                  <div className={styles.gradingForm}>
                    <div className={styles.gradingInputsRow}>
                      <div className={styles.gradeScoreGroup}>
                        <label
                          htmlFor={`grade-${latestSub.id}`}
                          className={styles.inputLabel}
                        >
                          Score:
                        </label>
                        <div className={styles.scoreInputWrapper}>
                          <input
                            id={`grade-${latestSub.id}`}
                            type="number"
                            min="0"
                            max={stepPoints}
                            className={styles.scoreInput}
                            placeholder="Score"
                            value={draft.grade}
                            onChange={(e) =>
                              onDraftChange(latestSub.id, "grade", e.target.value)
                            }
                          />
                          <span className={styles.scoreMaxText}>
                            / {stepPoints} pts
                          </span>
                        </div>
                      </div>

                      <div className={styles.feedbackGroup}>
                        <label
                          htmlFor={`feedback-${latestSub.id}`}
                          className={styles.inputLabel}
                        >
                          Feedback Comments:
                        </label>
                        <textarea
                          id={`feedback-${latestSub.id}`}
                          className={styles.feedbackTextarea}
                          placeholder="add additional feedback..."
                          value={draft.feedback}
                          onChange={(e) =>
                            onDraftChange(latestSub.id, "feedback", e.target.value)
                          }
                        />
                      </div>
                    </div>

                    <div className={styles.gradingActions}>
                      <button
                        type="button"
                        className={styles.saveGradeBtn}
                        disabled={isSaveDisabled}
                        onClick={() => onSaveGrade(latestSub.id)}
                      >
                        {isSaving ? (isGraded ? "Saving..." : "Submitting...") : isGraded ? "Change Grade" : "Submit Grade"}
                      </button>

                      {!isNoManualGrading && isGraded && (
                        <span className={styles.gradedByNotice}>
                          Graded by <strong>{getGraderDisplayName(latestSub, studentMap, course?.teacher_id)}</strong>
                        </span>
                      )}

                      {isAutograding && (
                        <span className={styles.autogradingNotice}>
                          You can grade this once autograding finishes.
                        </span>
                      )}

                      {isSaved && (
                        <span className={styles.saveSuccessNotice}>
                          <svg
                            width="14"
                            height="14"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="3"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          >
                            <polyline points="20 6 9 17 4 12" />
                          </svg>
                          <span>Grade submitted</span>
                        </span>
                      )}
                    </div>
                  </div>
                )}

                {/* Prior Attempts History */}
                {group.allSubmissions.length > 1 && (
                  <div className={styles.historySection}>
                    <button
                      type="button"
                      className={styles.historyToggleBtn}
                      onClick={() => toggleHistory(group.studentUserId)}
                    >
                      <svg
                        width="14"
                        height="14"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        style={{
                          transform: isHistoryExpanded ? "rotate(90deg)" : "none",
                          transition: "transform 0.15s ease",
                        }}
                      >
                        <polyline points="9 18 15 12 9 6" />
                      </svg>
                      <span>
                        {isHistoryExpanded ? "Hide" : "View"} previous attempts (
                        {group.allSubmissions.length - 1})
                      </span>
                    </button>

                    {isHistoryExpanded && (
                      <div className={styles.historyList}>
                        {group.allSubmissions.slice(1).map((priorSub, pIdx) => {
                          const attemptNum =
                            priorSub.solution?.attempts ??
                            group.allSubmissions.length - 1 - pIdx;
                          const priorDate = priorSub.createdAt
                            ? new Date(priorSub.createdAt).toLocaleString("en-US", {
                              month: "short",
                              day: "numeric",
                              hour: "numeric",
                              minute: "2-digit",
                            })
                            : "Prior attempt";

                          return (
                            <div key={priorSub.id} className={styles.historyItem}>
                              <div className={styles.historyItemHeader}>
                                <span>Attempt {attemptNum}</span>
                                <span>{priorDate}</span>
                                <span>
                                  {priorSub.grade !== undefined && priorSub.grade !== null
                                    ? `Grade: ${priorSub.grade} pts`
                                    : priorSub.status === "ERROR"
                                      ? GRADING_STATUS_LABELS.ERROR
                                      : "Ungraded"}
                                </span>
                                {!isNoManualGrading && isSubmissionGraded(priorSub) && (
                                  <span className={styles.historyGradedBy}>
                                    Graded by {getGraderDisplayName(priorSub, studentMap, course?.teacher_id)}
                                  </span>
                                )}
                              </div>
                              <div className={styles.priorContentSection}>
                                <SubmissionContentDisplay
                                  content={priorSub.content}
                                  submissionId={priorSub.id}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
