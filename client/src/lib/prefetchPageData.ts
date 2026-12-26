import { preloadRichText } from '@/app/components/rich-text/loaders';
import { getMailSettings, getEmailTemplates } from './api/admin-email.api';
import { listJobs } from './api/admin-jobs.api';
import { getAgentAccess } from './api/agent-access.api';
import { getAppShell } from './api/app-shell.api';
import { getAssignmentAttachments } from './api/assignment-attachments.api';
import {
  getAssignmentById,
  getAssignments,
  getAssignmentStudentBreakdown,
  getMyProgress,
} from './api/assignments.api';
import {
  getArchivedCourses,
  getCourseById,
  getCourseInvites,
  getCourseMemberCounts,
  getCourseMembers,
} from './api/courses.api';
import {
  getGraderConfig,
  getGraderConfigUsage,
  getGraderLimits,
  listGraderConfigs,
} from './api/grader-configs.api';
import { getGraderConfigBuilds } from './api/grader-images.api';
import { getGraderQueueCounts } from './api/grader-queue.api';
import { listGradingRunGroups } from './api/grading-runs.api';
import { getLab, listLabs } from './api/labs.api';
import { getNotificationSettings } from './api/notifications.api';
import { getSimilaritySummary } from './api/similarity.api';
import { getSteps, getStepProgress } from './api/steps.api';
import { getMyStorage, getStorageOverview } from './api/storage.api';
import { getTeacherDashboard, getTeacherPeople } from './api/teacher-overview.api';
import { getTransferOptions } from './api/transfer.api';
import { listUserFeedback } from './api/user-feedback.api';
import { searchUsers } from './api/users.api';
import type { CourseSection } from './coursePaths';

/** For pages that also show the user or their courses, or check who the user is. */
const withShell = (load: () => void) => () => {
  void getAppShell();
  load();
};

const PAGES: Record<string, () => void> = {
  '/teacher/dashboard': withShell(() => getTeacherDashboard.prefetch(new Date(new Date().setHours(0, 0, 0, 0)))),
  '/teacher/students': withShell(() => getTeacherPeople.prefetch()),
  '/teacher/assignments': withShell(() => {
    getAssignments.prefetch();
    getGraderQueueCounts.prefetch();
  }),
  '/student/dashboard': withShell(() => {
    getAssignments.prefetch();
    getMyProgress.prefetch();
  }),
  '/teacher/playground': () => {
    listLabs.prefetch();
    listGraderConfigs.prefetch();
  },
  '/teacher/playground/agents': () => {
    getAgentAccess.prefetch();
    listLabs.prefetch();
  },
  '/teacher/grader-configs': withShell(() => {
    listGraderConfigs.prefetch();
    getGraderLimits.prefetch();
  }),
  '/teacher/transfer': () => getTransferOptions.prefetch(),
  '/teacher/storage/mine': () => getMyStorage.prefetch(),
  '/courses/archived': () => getArchivedCourses.prefetch(),
  '/settings': withShell(() => getNotificationSettings.prefetch()),
  '/teacher/users': withShell(() => searchUsers.prefetch({ page: 1, pageSize: 25 })),
  '/teacher/jobs': () => listJobs.prefetch(),
  '/teacher/email': withShell(() => {
    getMailSettings.prefetch();
    getEmailTemplates.prefetch();
  }),
  '/teacher/storage': withShell(() => getStorageOverview.prefetch()),
  '/admin/feedback': () => listUserFeedback.prefetch({ page: 1, pageSize: 25 }),
};

const GRADER_CONFIG_PAGE = /^\/teacher\/grader-configs\/([1-9]\d{0,8})$/;
const LAB_PAGE = /^\/teacher\/playground\/([1-9]\d{0,8})$/;

function graderConfigPage(configId: number): void {
  getGraderConfig.prefetch(configId);
  getGraderLimits.prefetch();
  getGraderConfigUsage.prefetch(configId, { page: 1, pageSize: 15 });
  getGraderConfigBuilds.prefetch(configId, { page: 1, pageSize: 15 });
}

/** The lab itself. Its runs, shell and agent activity are live, so the page asks for those. */
function labPage(labId: number): void {
  getLab.prefetch(labId);
  getGraderLimits.prefetch();
}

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
  const configId = GRADER_CONFIG_PAGE.exec(path)?.[1];
  if (configId) return graderConfigPage(Number(configId));
  const labId = LAB_PAGE.exec(path)?.[1];
  if (labId) return labPage(Number(labId));

  const [, section, courseId, roster, assignmentId] = COURSE_PAGE.exec(path) ?? [];
  if (!section) {
    if (!PAGES[path]) return;
    PAGES[path]();
    return;
  }
  const inSection = section as CourseSection;
  void getCourseById(Number(courseId));
  if (assignmentId) assignmentPage(inSection, Number(assignmentId));
  else if (roster) rosterPage(inSection, Number(courseId));
  else coursePage(inSection, Number(courseId));
}
