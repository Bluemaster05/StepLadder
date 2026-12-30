import {
  logFiltersFromSearchParams,
  toAppLogsQuery,
  toRequestLogsQuery,
} from '@/app/components/admin-logs/types';
import { performanceFiltersFromSearchParams, rangeBounds } from '@/app/components/admin-performance/types';
import {
  filtersFromSearchParams,
  toFilterQuery,
  toScopeQuery,
  withFixedScope,
  type FixedRunScope,
} from '@/app/components/grading-runs/types';
import { preloadRichText } from '@/app/components/rich-text/loaders';
import { getMailSettings, getEmailTemplates } from './api/admin-email.api';
import { getSignUpSettings } from './api/sign-up-domains.api';
import { getJob, listJobRuns, listJobs } from './api/admin-jobs.api';
import { getLoggingSettings, getRequestLog, listAppLogs, listRequestLogs } from './api/admin-logs.api';
import {
  getEndpointPerformance,
  getRequestPerformance,
  getServerPerformance,
} from './api/admin-performance.api';
import { getAgentAccess } from './api/agent-access.api';
import {
  getAssignmentAnalytics,
  getAssignmentTimeline,
  getCourseAnalytics,
  getStepAnalytics,
} from './api/analytics.api';
import { getAppShell } from './api/app-shell.api';
import { getAssignmentAttachments } from './api/assignment-attachments.api';
import {
  getAssignmentById,
  getAssignments,
  getAssignmentStudentBreakdown,
  getMyProgress,
  getStudentCourseProgress,
} from './api/assignments.api';
import {
  getArchivedCourses,
  getCourseById,
  getCourseInvites,
  getCourseMemberCounts,
  getCourseMembers,
  getCourseMute,
  getPlatformCourseTotals,
} from './api/courses.api';
import {
  getGraderConfig,
  listCheckConfirmations,
  getGraderConfigUsage,
  getGraderLimits,
  listGraderConfigs,
} from './api/grader-configs.api';
import { canViewPlatform } from './routeAccess';
import { getGraderConfigBuilds, getGraderImageBuild } from './api/grader-images.api';
import { getGraderQueueCounts, listGraderQueue } from './api/grader-queue.api';
import {
  getGradingHealth,
  getGradingRun,
  getGradingRunsSummary,
  getSubmissionDetail,
  listGradingRunGroups,
  listGradingRuns,
} from './api/grading-runs.api';
import { getLiveGrading } from './api/live-grading.api';
import { getLab, listLabs } from './api/labs.api';
import { getNotificationSettings, listNotifications } from './api/notifications.api';
import { getSimilaritySummary, getSolutionSimilarity, listSimilarityGroups } from './api/similarity.api';
import { getStepById, getSteps, getStepProgress } from './api/steps.api';
import { getMyStorage, getStorageOverview, getUserStorage } from './api/storage.api';
import { getTeacherDashboard, getTeacherPeople } from './api/teacher-overview.api';
import { getTransferOptions } from './api/transfer.api';
import { listUserFeedback } from './api/user-feedback.api';
import { getUserById, getUserRoleOptions, searchUsers } from './api/users.api';
import type { CourseSection } from './coursePaths';

const DAY_MS = 24 * 60 * 60 * 1000;

/** The first page of a grader's list, with its first row open. */
function graderQueue(scope: { courseId?: number; assignmentId?: number; stepId?: number }): void {
  preloadRichText();
  void listGraderQueue
    .prefetch({ ...scope, state: 'needs-grading', sort: 'recent', limit: 50, openFirst: true })
    .then((queue) => {
      // The open row's similarity flags. Work by course staff is never compared
      const item = queue?.first?.item;
      if (item && !item.isStaffSubmission) void getSolutionSimilarity.prefetch(item.solutionId);
    });
}

function gradingRuns(params: URLSearchParams, fixed: FixedRunScope = {}): void {
  const filters = withFixedScope(filtersFromSearchParams(params), fixed);
  const query = toFilterQuery(filters, Date.now());
  void getAppShell();
  getGradingHealth.prefetch(toScopeQuery(filters));
  getGradingRunsSummary.prefetch(query);
  listGradingRuns.prefetch({ ...query, limit: 50 });
  if (filters.courseId !== null) {
    getAssignments.prefetch(filters.courseId);
    void getCourseById(filters.courseId);
  }
  if (filters.assignmentId !== null) getSteps.prefetch(filters.assignmentId);
  if (fixed.assignmentId) void getAssignmentById(fixed.assignmentId);
}

function logs(params: URLSearchParams): void {
  const filters = logFiltersFromSearchParams(params);
  void getAppShell();
  if (filters.tab === 'requests') {
    listRequestLogs.prefetch({ ...toRequestLogsQuery(filters, Date.now()), limit: 50 });
  } else {
    listAppLogs.prefetch({ ...toAppLogsQuery(filters, Date.now()), limit: 50 });
  }
  getLoggingSettings.prefetch();
}

function performance(params: URLSearchParams): void {
  const { range, endpoint } = performanceFiltersFromSearchParams(params);
  const bounds = rangeBounds(range, Date.now());
  void getAppShell();
  getRequestPerformance.prefetch({ ...bounds, ...endpoint });
  if (!endpoint) getEndpointPerformance.prefetch(bounds);
  getServerPerformance.prefetch(bounds);
  listRequestLogs.prefetch({ ...bounds, ...endpoint, sort: 'slowest', limit: 10 });
}

function adminDashboard(): void {
  const dayAgo = new Date(Date.now() - DAY_MS).toISOString();
  void getAppShell();
  searchUsers.prefetch({ pageSize: 1 });
  getPlatformCourseTotals.prefetch();
  getGradingHealth.prefetch({});
  getGradingRunsSummary.prefetch({ from: new Date(Date.now() - 7 * DAY_MS).toISOString() });
  listAppLogs.prefetch({ level: 'ERROR', from: dayAgo, limit: 100 });
  listRequestLogs.prefetch({ status: '5xx', from: dayAgo, limit: 100 });
  listAppLogs.prefetch({ limit: 5 });
  listJobs.prefetch();
  getGraderLimits.prefetch();
  getLoggingSettings.prefetch();
  listGraderConfigs.prefetch();
}

function coursePage(section: CourseSection, courseId: number): void {
  getAssignments.prefetch(courseId);
  getCourseMute.prefetch(courseId);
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

function overviewPage(assignmentId: number): void {
  void getAssignmentById(assignmentId);
  getSteps.prefetch(assignmentId);
  getAssignmentStudentBreakdown.prefetch(assignmentId);
}

/**
 * The pages, by address. `:name` stands for one part of it, and `id` turns that into a number.
 * Under `/:section/courses/:course` the course itself is always loaded too.
 */
type LoadPage = (id: (name: string) => number, params: URLSearchParams, part: (name: string) => string) => void;

const PAGES: [path: string, load: LoadPage][] = [
  [
    '/teacher/dashboard',
    () => {
      void getAppShell();
      getTeacherDashboard.prefetch(new Date(new Date().setHours(0, 0, 0, 0)));
    },
  ],
  [
    '/teacher/students',
    () => {
      void getAppShell();
      getTeacherPeople.prefetch();
    },
  ],
  [
    '/teacher/assignments',
    () => {
      void getAppShell();
      getAssignments.prefetch();
      getGraderQueueCounts.prefetch();
    },
  ],
  [
    '/student/dashboard',
    () => {
      void getAppShell();
      getAssignments.prefetch();
      getMyProgress.prefetch();
    },
  ],
  ['/admin/dashboard', adminDashboard],

  // Courses
  ['/:section/courses/:course', (id, _, part) => coursePage(part('section') as CourseSection, id('course'))],
  ['/:section/courses/:course/students', (id, _, part) => rosterPage(part('section') as CourseSection, id('course'))],
  [
    '/:section/courses/:course/students/:student/grades',
    (id) => getStudentCourseProgress.prefetch(id('course'), id('student')),
  ],
  ['/teacher/courses/:course/analytics', (id) => getCourseAnalytics.prefetch(id('course'))],
  [
    '/:section/courses/:course/assignments/:assignment',
    (id, _, part) => assignmentPage(part('section') as CourseSection, id('assignment')),
  ],
  ['/:section/courses/:course/assignments/:assignment/progress-overview', (id) => overviewPage(id('assignment'))],
  [
    '/:section/courses/:course/assignments/:assignment/similarity',
    (id) => {
      void getAssignmentById(id('assignment'));
      getSimilaritySummary.prefetch(id('assignment'));
      listSimilarityGroups.prefetch(id('assignment'), { status: 'OPEN', page: 1, pageSize: 20 });
    },
  ],
  [
    '/teacher/courses/:course/assignments/:assignment/analytics',
    (id, params) => {
      getAssignmentAnalytics.prefetch(id('assignment'));
      if (params.get('tab') === 'students') getAssignmentTimeline.prefetch(id('assignment'), 1, 15);
    },
  ],
  [
    '/teacher/courses/:course/assignments/:assignment/analytics/steps/:step',
    (id) => getStepAnalytics.prefetch(id('step')),
  ],
  [
    '/:section/courses/:course/assignments/:assignment/live-grading',
    (id) => {
      void getCourseById(id('course'));
      void getAssignmentById(id('assignment'));
      getLiveGrading.prefetch(id('assignment'));
    },
  ],
  [
    '/:section/courses/:course/assignments/:assignment/grading-runs',
    (id, params) => gradingRuns(params, { courseId: id('course'), assignmentId: id('assignment') }),
  ],

  // Graders
  [
    '/teacher/grader',
    () => {
      void getAppShell();
      getAssignments.prefetch();
      graderQueue({});
    },
  ],
  [
    '/courses/:course/grader',
    (id) => {
      void getCourseById(id('course'));
      getAssignments.prefetch(id('course'));
      graderQueue({ courseId: id('course') });
    },
  ],
  [
    '/:section/courses/:course/assignments/:assignment/grader',
    (id) => {
      void getAssignmentById(id('assignment'));
      getSteps.prefetch(id('assignment'));
      graderQueue({ assignmentId: id('assignment') });
    },
  ],
  [
    '/:section/courses/:course/assignments/:assignment/grading/:step',
    (id) => {
      void getAssignmentById(id('assignment'));
      getStepById.prefetch(id('step'));
      graderQueue({ stepId: id('step') });
    },
  ],

  // Grading runs
  ['/:section/grading-runs', (_, params) => gradingRuns(params)],
  [
    '/:section/grading-runs/:run',
    (id) => {
      void getAppShell();
      getGradingRun.prefetch(id('run'));
    },
  ],
  [
    '/:section/submissions/:submission',
    (id) => {
      void getAppShell();
      getSubmissionDetail.prefetch(id('submission'));
    },
  ],

  // Playground and grader configs
  [
    '/teacher/playground',
    () => {
      listLabs.prefetch();
      listGraderConfigs.prefetch();
    },
  ],
  [
    '/teacher/playground/agents',
    () => {
      getAgentAccess.prefetch();
      listLabs.prefetch();
    },
  ],
  [
    '/teacher/playground/:lab',
    // Only the lab itself: its runs, shell and agent activity depend on what is open
    (id) => {
      getLab.prefetch(id('lab'));
      getGraderLimits.prefetch();
    },
  ],
  [
    '/teacher/grader-configs',
    () => {
      // Only platform admins and viewers may load the confirmations
      void getAppShell().then((res) => {
        if (res.success && canViewPlatform(res.data.user.roles)) {
          void listCheckConfirmations.prefetch({ page: 1, pageSize: 10 });
        }
      });
      listGraderConfigs.prefetch();
      getGraderLimits.prefetch();
    },
  ],
  [
    '/teacher/grader-configs/new',
    () => {
      listGraderConfigs.prefetch();
      getGraderLimits.prefetch();
    },
  ],
  [
    '/teacher/grader-configs/:config',
    (id) => {
      void getAppShell();
      getGraderConfig.prefetch(id('config'));
      getGraderLimits.prefetch();
      getGraderConfigUsage.prefetch(id('config'), { page: 1, pageSize: 15 });
      getGraderConfigBuilds.prefetch(id('config'), { page: 1, pageSize: 15 });
    },
  ],
  [
    '/teacher/grader-configs/:config/edit',
    (id) => {
      getGraderConfig.prefetch(id('config'));
      getGraderLimits.prefetch();
    },
  ],
  ['/teacher/grader-configs/:config/builds/:build', (id) => getGraderImageBuild.prefetch(id('build'))],

  // Account and platform
  ['/notifications', () => listNotifications.prefetch({ unreadOnly: false, limit: 20 })],
  ['/courses/archived', () => getArchivedCourses.prefetch()],
  ['/teacher/transfer', () => getTransferOptions.prefetch()],
  [
    '/settings',
    () => {
      void getAppShell();
      getNotificationSettings.prefetch();
    },
  ],
  [
    '/teacher/users',
    () => {
      void getAppShell();
      searchUsers.prefetch({ page: 1, pageSize: 25 });
    },
  ],
  [
    '/teacher/users/:user',
    (id) => {
      void getAppShell();
      getUserById.prefetch(id('user'));
      getUserRoleOptions.prefetch(id('user'));
    },
  ],
  [
    '/teacher/jobs',
    () => {
      void getAppShell();
      listJobs.prefetch();
    },
  ],
  [
    '/teacher/jobs/:job',
    (_id, _params, part) => {
      void getAppShell();
      getJob.prefetch(part('job'));
      listJobRuns.prefetch(part('job'), { page: 1, pageSize: 20 });
    },
  ],
  [
    '/teacher/sign-up',
    () => {
      getSignUpSettings.prefetch();
    },
  ],
  [
    '/teacher/email',
    () => {
      void getAppShell();
      getMailSettings.prefetch();
      getEmailTemplates.prefetch();
    },
  ],
  [
    '/teacher/storage',
    () => {
      void getAppShell();
      getStorageOverview.prefetch();
    },
  ],
  ['/teacher/storage/mine', () => getMyStorage.prefetch()],
  [
    '/teacher/storage/users/:user',
    (id) => {
      void getAppShell();
      getUserStorage.prefetch(id('user'));
    },
  ],
  [
    '/admin/feedback',
    () => {
      void getAppShell();
      listUserFeedback.prefetch({ page: 1, pageSize: 25 });
    },
  ],
  ['/teacher/logs', (_, params) => logs(params)],
  [
    '/teacher/logs/requests/:request',
    (id) => {
      void getAppShell();
      getRequestLog.prefetch(id('request'));
    },
  ],
  ['/teacher/performance', (_, params) => performance(params)],
];

/** What `:name` may be. Anything else is a number, so /playground/agents isn't a lab. */
const PART_PATTERNS: Record<string, string> = { section: 'teacher|ta|student', job: '[^/]+' };

const ROUTES = PAGES.map(([path, load]) => ({
  pattern: new RegExp(
    `^${path.replace(/:(\w+)/g, (_, name: string) => `(?<${name}>${PART_PATTERNS[name] ?? '[1-9]\\d{0,8}'})`)}$`
  ),
  load,
}));

/**
 * Starts loading the data of the page at `href`, for when the user is about to open it. Pages
 * that aren't here load as usual. A request must ask for the same as the page's own, or it's
 * made twice. Pages that show work as it happens ask again right after they open (see
 * `isFetchedAhead`).
 */
export function prefetchPageData(href: string): void {
  const { pathname, searchParams } = new URL(href, 'http://localhost');
  for (const { pattern, load } of ROUTES) {
    const match = pattern.exec(pathname);
    if (!match) continue;
    const part = (name: string) => decodeURIComponent(match.groups?.[name] ?? '');
    if (pathname.startsWith(`/${part('section') || 'teacher'}/courses/`) && part('course')) {
      void getCourseById(Number(part('course')));
    }
    load((name) => Number(part(name)), searchParams, part);
    return;
  }
}
