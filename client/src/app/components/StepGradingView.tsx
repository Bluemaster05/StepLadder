"use client";

import React, { useEffect, useState, useMemo, useCallback } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  getSubmissions,
  updateSubmission,
  checkoffSubmission,
  SubmissionResponseDto,
} from "@/lib/api/submissions.api";
import { getStepById, StepResponseDto } from "@/lib/api/steps.api";
import { getAssignmentById, AssignmentResponseDto } from "@/lib/api/assignments.api";
import { getCourseById, getCourseMembers, CourseResponseDto } from "@/lib/api/courses.api";
import { RichTextViewer, type JSONContent } from "@/app/components/rich-text";
import styles from "./StepGradingView.module.css";

interface StepGradingViewProps {
  rolePrefix: "teacher" | "ta";
}

interface StudentSubmissionGroup {
  studentUserId: number;
  studentName: string;
  studentEmail: string;
  latestSubmission: SubmissionResponseDto;
  allSubmissions: SubmissionResponseDto[];
}

function SubmissionContentDisplay({
  content,
  submissionId,
}: {
  content?: string | null;
  submissionId: number;
}) {
  const [viewRaw, setViewRaw] = useState(false);

  if (!content) {
    return <div className={styles.contentBox}>(Empty submission content)</div>;
  }

  if (content.endsWith(".zip")) {
    return (
      <a
        href={`/api/submissions/${submissionId}`}
        target="_blank"
        rel="noopener noreferrer"
        className={styles.fileDownloadBox}
        title="Download submission zip"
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
        >
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
          <polyline points="7 10 12 15 17 10" />
          <line x1="12" y1="15" x2="12" y2="3" />
        </svg>
        <span>{content}</span>
      </a>
    );
  }

  // Check if content is TipTap JSON doc
  let parsedJsonDoc: JSONContent | null = null;
  const trimmed = content.trim();

  if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
    try {
      const obj = JSON.parse(trimmed);
      if (obj && typeof obj === "object" && obj.type === "doc") {
        parsedJsonDoc = obj as JSONContent;
      }
    } catch {
      // Not JSON
    }
  }

  const isHtml = !parsedJsonDoc && trimmed.startsWith("<") && trimmed.endsWith(">");

  if (parsedJsonDoc || isHtml) {
    return (
      <div className={styles.richTextWrapper}>
        <div className={styles.contentHeaderRow}>
          <button
            type="button"
            className={styles.toggleRawBtn}
            onClick={() => setViewRaw(!viewRaw)}
          >
            {viewRaw ? "View Formatted Text" : "View Raw"}
          </button>
        </div>

        {viewRaw ? (
          <div className={styles.contentBox}>{content}</div>
        ) : (
          <div className={styles.richTextContentBox}>
            <RichTextViewer content={parsedJsonDoc || trimmed} />
          </div>
        )}
      </div>
    );
  }

  return <div className={styles.contentBox}>{content}</div>;
}

export function StepGradingView({ rolePrefix }: StepGradingViewProps) {
  const params = useParams();
  const courseId = params?.courseId ? Number(params.courseId) : 1;
  const assignmentId = params?.assignmentId ? Number(params.assignmentId) : 1;
  const stepId = params?.stepId ? Number(params.stepId) : 1;

  const [course, setCourse] = useState<CourseResponseDto | null>(null);
  const [assignment, setAssignment] = useState<AssignmentResponseDto | null>(null);
  const [step, setStep] = useState<StepResponseDto | null>(null);
  const [submissions, setSubmissions] = useState<SubmissionResponseDto[]>([]);
  const [studentMap, setStudentMap] = useState<
    Map<number, { name: string; email: string }>
  >(new Map());

  const [loading, setLoading] = useState(true);
  const [filterTab, setFilterTab] = useState<"all" | "needs-grading" | "graded">("all");

  // Inline grading drafts: submissionId -> { grade: string, feedback: string }
  const [gradeDrafts, setGradeDrafts] = useState<
    Record<number, { grade: string; feedback: string }>
  >({});
  const [savingSubIds, setSavingSubIds] = useState<Set<number>>(new Set());
  const [saveSuccessIds, setSaveSuccessIds] = useState<Set<number>>(new Set());
  const [expandedHistoryUserIds, setExpandedHistoryUserIds] = useState<Set<number>>(new Set());

  const loadData = useCallback(async () => {
    try {
      setLoading(true);

      const [courseRes, assignRes, stepRes, membersRes, subsRes] =
        await Promise.all([
          getCourseById(courseId),
          getAssignmentById(assignmentId),
          getStepById(stepId),
          getCourseMembers(courseId),
          getSubmissions(),
        ]);

      if (courseRes.success && courseRes.data) {
        setCourse(courseRes.data);
      }
      if (assignRes.success && assignRes.data) {
        setAssignment(assignRes.data);
      }
      if (stepRes.success && stepRes.data) {
        setStep(stepRes.data);
      }

      // Build student lookup map: userId -> { name, email }
      const sMap = new Map<number, { name: string; email: string }>();
      if (membersRes.success && membersRes.data) {
        membersRes.data.forEach((m) => {
          if (m.user) {
            const email = m.user.email || "";
            const handle = email.split("@")[0] || "Student";
            const formattedName =
              handle.charAt(0).toUpperCase() + handle.slice(1);
            sMap.set(m.user.id, { name: formattedName, email });
          }
        });
      }
      setStudentMap(sMap);

      // Filter submissions for this specific step
      if (subsRes.success && subsRes.data) {
        const stepSubs = subsRes.data.filter(
          (s) => s.solution && Number(s.solution.step) === stepId
        );
        setSubmissions(stepSubs);

        // Pre-populate drafts for these submissions
        const drafts: Record<number, { grade: string; feedback: string }> = {};
        stepSubs.forEach((sub) => {
          drafts[sub.id] = {
            grade: sub.grade !== undefined && sub.grade !== null ? String(sub.grade) : "",
            feedback: sub.feedbackHtml || "",
          };
        });
        setGradeDrafts(drafts);
      } else {
        setSubmissions([]);
      }
    } catch {
      setSubmissions([]);
    } finally {
      setLoading(false);
    }
  }, [courseId, assignmentId, stepId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Group submissions by student
  const studentGroups = useMemo<StudentSubmissionGroup[]>(() => {
    const groupMap = new Map<number, SubmissionResponseDto[]>();

    submissions.forEach((sub) => {
      const uId = sub.solution?.user ?? 0;
      const existing = groupMap.get(uId) || [];
      existing.push(sub);
      groupMap.set(uId, existing);
    });

    const groups: StudentSubmissionGroup[] = [];
    groupMap.forEach((subs, uId) => {
      // Sort newest first
      subs.sort((a, b) => {
        const timeA = new Date(a.createdAt).getTime();
        const timeB = new Date(b.createdAt).getTime();
        return timeB - timeA || b.id - a.id;
      });

      const studentInfo = studentMap.get(uId) || {
        name: `Student #${uId}`,
        email: `student${uId}@school.edu`,
      };

      groups.push({
        studentUserId: uId,
        studentName: studentInfo.name,
        studentEmail: studentInfo.email,
        latestSubmission: subs[0],
        allSubmissions: subs,
      });
    });

    return groups;
  }, [submissions, studentMap]);

  // Filtered student groups based on status tabs
  const filteredGroups = useMemo(() => {
    return studentGroups.filter((g) => {
      const latest = g.latestSubmission;
      const isGraded = latest.grade !== undefined && latest.grade !== null;

      if (filterTab === "needs-grading" && isGraded) return false;
      if (filterTab === "graded" && !isGraded) return false;

      return true;
    });
  }, [studentGroups, filterTab]);

  // Metrics
  const gradedCount = useMemo(
    () =>
      studentGroups.filter(
        (g) =>
          g.latestSubmission.grade !== undefined &&
          g.latestSubmission.grade !== null
      ).length,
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

  // Handle grade/feedback input change
  const handleDraftChange = (
    subId: number,
    field: "grade" | "feedback",
    value: string
  ) => {
    setGradeDrafts((prev) => ({
      ...prev,
      [subId]: {
        ...(prev[subId] || { grade: "", feedback: "" }),
        [field]: value,
      },
    }));
  };

  // Save grade action
  const handleSaveGrade = async (subId: number) => {
    const draft = gradeDrafts[subId];
    if (!draft) return;

    const parsedGrade = draft.grade.trim() === "" ? 0 : Number(draft.grade);
    if (isNaN(parsedGrade)) return;

    setSavingSubIds((prev) => new Set([...prev, subId]));

    try {
      const res = await updateSubmission(subId, {
        grade: parsedGrade,
        feedback_html: draft.feedback,
      });

      if (res.success && res.data) {
        // Update local submissions list
        setSubmissions((prev) =>
          prev.map((s) => (s.id === subId ? { ...s, grade: parsedGrade, feedbackHtml: draft.feedback } : s))
        );

        setSaveSuccessIds((prev) => new Set([...prev, subId]));
        setTimeout(() => {
          setSaveSuccessIds((prev) => {
            const next = new Set(prev);
            next.delete(subId);
            return next;
          });
        }, 2500);
      }
    } catch {
      // Handle error
    } finally {
      setSavingSubIds((prev) => {
        const next = new Set(prev);
        next.delete(subId);
        return next;
      });
    }
  };

  // Checkoff step action
  const handleCheckoff = async (subId: number) => {
    setSavingSubIds((prev) => new Set([...prev, subId]));
    try {
      const res = await checkoffSubmission(subId, { approve: true });
      if (res.success && res.data) {
        setSubmissions((prev) =>
          prev.map((s) => (s.id === subId ? { ...s, grade: step?.points ?? 10 } : s))
        );
      }
    } catch {
      // Handle error
    } finally {
      setSavingSubIds((prev) => {
        const next = new Set(prev);
        next.delete(subId);
        return next;
      });
    }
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
          <span className={styles.stepWorthBadge}>
            Worth: {stepPoints} pts
          </span>
        </div>
      </div>

      {/* Toolbar: Filter Tabs */}
      <div className={styles.toolbar}>
        <div className={styles.filterTabs}>
          <button
            type="button"
            className={`${styles.tabBtn} ${filterTab === "all" ? styles.tabBtnActive : ""
              }`}
            onClick={() => setFilterTab("all")}
          >
            All ({studentGroups.length})
          </button>
          <button
            type="button"
            className={`${styles.tabBtn} ${filterTab === "needs-grading" ? styles.tabBtnActive : ""
              }`}
            onClick={() => setFilterTab("needs-grading")}
          >
            Needs Grading ({needsGradingCount})
          </button>
          <button
            type="button"
            className={`${styles.tabBtn} ${filterTab === "graded" ? styles.tabBtnActive : ""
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
          {filterTab !== "all"
            ? `No submissions found in '${filterTab}' category.`
            : "No submissions recorded for this step yet."}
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

            const draft = gradeDrafts[latestSub.id] || {
              grade: isGraded ? String(latestSub.grade) : "",
              feedback: latestSub.feedbackHtml || "",
            };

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

                {/* Submitted Content Preview */}
                <div className={styles.contentSection}>
                  <span className={styles.contentLabel}>Submitted Content:</span>
                  <SubmissionContentDisplay
                    content={latestSub.content}
                    submissionId={latestSub.id}
                  />
                </div>

                {/* Inline Grading Form */}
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
                            handleDraftChange(latestSub.id, "grade", e.target.value)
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
                          handleDraftChange(latestSub.id, "feedback", e.target.value)
                        }
                      />
                    </div>
                  </div>

                  <div className={styles.gradingActions}>
                    <button
                      type="button"
                      className={styles.saveGradeBtn}
                      disabled={isSaving}
                      onClick={() => handleSaveGrade(latestSub.id)}
                    >
                      {isSaving ? "Saving..." : "Save Grade"}
                    </button>

                    {step?.completionCriterion === "MANUAL_CHECKOFF" && (
                      <button
                        type="button"
                        className={styles.checkoffBtn}
                        disabled={isSaving}
                        onClick={() => handleCheckoff(latestSub.id)}
                      >
                        Approve / Check Off
                      </button>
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
                        <span>Saved</span>
                      </span>
                    )}
                  </div>
                </div>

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
                                    : "Ungraded"}
                                </span>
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
