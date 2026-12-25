import { preloadRichText } from '@/app/components/rich-text/loaders';
import { getAppShell } from './api/app-shell.api';
import { getAssignmentAttachments } from './api/assignment-attachments.api';
import {
  getAssignmentById,
  getAssignments,
  getAssignmentStudentBreakdown,
  getMyProgress,
} from './api/assignments.api';
import { getCourseById, getCourseInvites, getCourseMemberCounts, getCourseMembers } from './api/courses.api';
import { getGraderQueueCounts } from './api/grader-queue.api';
import { listGradingRunGroups } from './api/grading-runs.api';
import { getSimilaritySummary } from './api/similarity.api';
import { getSteps, getStepProgress } from './api/steps.api';
import { getTeacherDashboard, getTeacherPeople } from './api/teacher-overview.api';
import type { CourseSection } from './coursePaths';

const PAGES: Record<string, () => void> = {
  '/teacher/dashboard': () => getTeacherDashboard.prefetch(new Date(new Date().setHours(0, 0, 0, 0))),
  '/teacher/students': () => getTeacherPeople.prefetch(),
  '/teacher/assignments': () => {
    getAssignments.prefetch();
    getGraderQueueCounts.prefetch();
  },
  '/student/dashboard': () => {
    getAssignments.prefetch();
    getMyProgress.prefetch();
  },
};

function coursePage(section: CourseSection, courseId: number): void {
  getAssignments.prefetch(courseId);
  if (section === 'student') {
    getMyProgress.prefetch(courseId);
    return;
  }
  getCourseMemberCounts.prefetch(courseId);
  getGraderQueueCounts.prefetch({ courseId });
}

function rosterPage(section: CourseSection, courseId: number): void {
  if (section === 'student') return;
  getCourseMembers.prefetch(courseId);
  if (section === 'teacher') getCourseInvites.prefetch(courseId);
}

function assignmentPage(section: CourseSection, assignmentId: number): void {
  preloadRichText();
  void getAssignmentById(assignmentId);
  getSteps.prefetch(assignmentId);
  getStepProgress.prefetch(assignmentId);
  getAssignmentAttachments.prefetch(assignmentId);
  if (section === 'student') return;
  getGraderQueueCounts.prefetch({ assignmentId });
  getSimilaritySummary.prefetch(assignmentId);
  getAssignmentStudentBreakdown.prefetch(assignmentId);
  listGradingRunGroups.prefetch({ by: 'step', assignmentId, limit: 100 });
}

const COURSE_PAGE = /^\/(teacher|ta|student)\/courses\/([1-9]\d{0,8})(?:\/(students)|\/assignments\/([1-9]\d{0,8}))?$/;

/**
 * Starts loading the data of the page at `href`, for when the user is about to open it. Pages
 * that aren't here load as usual. A request must have the same arguments as the page's own,
 * or it's made twice. Leave out pages that show work as it happens, like grading runs.
 */
export function prefetchPageData(href: string): void {
  const path = href.split(/[?#]/)[0];
  const [, section, courseId, roster, assignmentId] = COURSE_PAGE.exec(path) ?? [];
  if (!section) {
    if (!PAGES[path]) return;
    // These all list the user's courses
    void getAppShell();
    PAGES[path]();
    return;
  }
  const inSection = section as CourseSection;
  void getCourseById(Number(courseId));
  if (assignmentId) assignmentPage(inSection, Number(assignmentId));
  else if (roster) rosterPage(inSection, Number(courseId));
  else coursePage(inSection, Number(courseId));
}
