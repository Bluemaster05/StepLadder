import type { SubmissionResponseDto } from "@/lib/api/submissions.api";
import type { StepResponseDto } from "@/lib/api/steps.api";
import type { MembershipResponseDto } from "@/lib/api/courses.api";
import type { GradingTimeline } from "@/app/components/grading-status/types";

export type GraderRolePrefix = "teacher" | "ta";
export type GraderFilterTab = "needs-grading" | "graded";
export type NeedsGradingSortOption = "recent" | "step";

export interface GradeDraft {
  grade: string;
  feedback: string;
}

export interface StudentInfo {
  name: string;
  email: string;
}

export interface StepSubmissionItem {
  id: string; // `${stepId}_${studentUserId}`
  stepId: number;
  step: StepResponseDto;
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
  };
}

export function buildStudentMap(members: MembershipResponseDto[]): Map<number, StudentInfo> {
  const sMap = new Map<number, StudentInfo>();
  members.forEach((m) => {
    if (m.user) {
      const email = m.user.email || "";
      const handle = email.split("@")[0] || "Student";
      const formattedName = handle.charAt(0).toUpperCase() + handle.slice(1);
      sMap.set(m.user.id, { name: formattedName, email });
    }
  });
  return sMap;
}

export function createGradeDrafts(submissions: SubmissionResponseDto[]): Record<number, GradeDraft> {
  const drafts: Record<number, GradeDraft> = {};
  submissions.forEach((sub) => {
    drafts[sub.id] = {
      grade: isSubmissionGraded(sub) ? String(sub.grade) : "",
      feedback: sub.feedbackHtml || "",
    };
  });
  return drafts;
}

export function extractId(val: unknown): number {
  if (typeof val === 'number') return val;
  if (typeof val === 'object' && val !== null && 'id' in val) {
    const idVal = (val as { id: unknown }).id;
    return typeof idVal === 'number' ? idVal : Number(idVal);
  }
  const parsed = Number(val);
  return isNaN(parsed) ? 0 : parsed;
}

export function groupAssignmentSubmissions(
  submissions: SubmissionResponseDto[],
  steps: StepResponseDto[],
  studentMap: Map<number, StudentInfo>
): StepSubmissionItem[] {
  const stepMap = new Map<number, StepResponseDto>();
  steps.forEach((st) => stepMap.set(st.id, st));

  // Group by `${stepId}_${userId}`
  const groupMap = new Map<string, SubmissionResponseDto[]>();

  submissions.forEach((sub) => {
    const sId = extractId(sub.solution?.step);
    const uId = extractId(sub.solution?.user);
    if (!sId || !uId || !stepMap.has(sId)) return;

    const key = `${sId}_${uId}`;
    const existing = groupMap.get(key) || [];
    existing.push(sub);
    groupMap.set(key, existing);
  });

  const items: StepSubmissionItem[] = [];

  groupMap.forEach((subs, key) => {
    // Sort newest first
    subs.sort((a, b) => {
      const timeA = new Date(a.createdAt).getTime();
      const timeB = new Date(b.createdAt).getTime();
      return timeB - timeA || b.id - a.id;
    });

    const [sIdStr, uIdStr] = key.split("_");
    const sId = Number(sIdStr);
    const uId = Number(uIdStr);
    const step = stepMap.get(sId)!;
    const studentInfo = studentMap.get(uId) || {
      name: `Student #${uId}`,
      email: `student${uId}@school.edu`,
    };

    items.push({
      id: key,
      stepId: sId,
      step,
      studentUserId: uId,
      studentName: studentInfo.name,
      studentEmail: studentInfo.email,
      latestSubmission: subs[0],
      allSubmissions: subs,
    });
  });

  return items;
}

export function getGraderDisplayName(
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
