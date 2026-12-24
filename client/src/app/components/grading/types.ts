import type { SubmissionResponseDto } from "@/lib/api/submissions.api";
import type { MembershipResponseDto } from "@/lib/api/courses.api";
import type { GradingTimeline } from "@/app/components/grading-status/types";
import { formatUserName } from "@/lib/userName";
import { feedbackDraftOf } from "@/app/components/assignment-grader/types";

export type GradingRolePrefix = "teacher" | "ta";

export type GradingFilterTab = "needs-grading" | "graded";

export interface GradeDraft {
  grade: string;
  feedback: string;
}

export interface StudentInfo {
  name: string;
  email: string;
}

export interface StudentSubmissionGroup {
  studentUserId: number;
  studentName: string;
  studentEmail: string;
  latestSubmission: SubmissionResponseDto;
  allSubmissions: SubmissionResponseDto[];
}

export function isSubmissionGraded(submission: SubmissionResponseDto): boolean {
  return submission.grade !== undefined && submission.grade !== null;
}

export function timelineFromSubmission(submission: SubmissionResponseDto): GradingTimeline {
  return {
    status: submission.status,
    errorReason: submission.gradingError ?? null,
    submittedAt: submission.createdAt,
    queuedAt: submission.gradingQueuedAt ?? null,
    startedAt: submission.gradingStartedAt ?? null,
    finishedAt: submission.gradingFinishedAt ?? null,
    queuePosition: null,
  };
}

// Build student lookup map: userId -> { name, email }
export function buildStudentMap(members: MembershipResponseDto[]): Map<number, StudentInfo> {
  const sMap = new Map<number, StudentInfo>();
  members.forEach((m) => {
    if (m.user) {
      sMap.set(m.user.id, { name: formatUserName(m.user, "Student"), email: m.user.email });
    }
  });
  return sMap;
}

export function createGradeDrafts(submissions: SubmissionResponseDto[]): Record<number, GradeDraft> {
  const drafts: Record<number, GradeDraft> = {};
  submissions.forEach((sub) => {
    drafts[sub.id] = {
      grade: isSubmissionGraded(sub) ? String(sub.grade) : "",
      feedback: feedbackDraftOf(sub),
    };
  });
  return drafts;
}

export function extractId(val: unknown): number {
  if (typeof val === "number") return val;
  if (typeof val === "object" && val !== null && "id" in val) {
    const idVal = (val as { id: unknown }).id;
    return typeof idVal === "number" ? idVal : Number(idVal);
  }
  const parsed = Number(val);
  return isNaN(parsed) ? 0 : parsed;
}

// Group submissions by student, newest submission first
export function groupSubmissionsByStudent(
  submissions: SubmissionResponseDto[],
  studentMap: Map<number, StudentInfo>
): StudentSubmissionGroup[] {
  const groupMap = new Map<number, SubmissionResponseDto[]>();

  submissions.forEach((sub) => {
    const uId = extractId(sub.solution?.user);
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
      email: "Email unavailable",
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
}
