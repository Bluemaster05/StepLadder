import { act, render, screen } from '@testing-library/react';
import type { ComponentType } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import StudentCoursePage from '@/app/(app)/student/courses/[courseId]/page';
import StudentDashboardPage from '@/app/(app)/student/dashboard/page';
import TaCoursePage from '@/app/(app)/ta/courses/[courseId]/page';
import TeacherAssignmentsPage from '@/app/(app)/teacher/assignments/page';
import TeacherAssignmentPage from '@/app/(app)/teacher/courses/[courseId]/assignments/[assignmentId]/page';
import TeacherCoursePage from '@/app/(app)/teacher/courses/[courseId]/page';
import TeacherRosterPage from '@/app/(app)/teacher/courses/[courseId]/students/page';
import TeacherDashboardPage from '@/app/(app)/teacher/dashboard/page';
import TeacherStudentsPage from '@/app/(app)/teacher/students/page';
import PlaygroundPage from '@/app/(app)/teacher/playground/page';
import AgentsPage from '@/app/(app)/teacher/playground/agents/page';
import GraderConfigsPage from '@/app/(app)/teacher/grader-configs/page';
import GraderConfigPage from '@/app/(app)/teacher/grader-configs/[configId]/page';
import TransferPage from '@/app/(app)/teacher/transfer/page';
import MyStoragePage from '@/app/(app)/teacher/storage/mine/page';
import ArchivedCoursesPage from '@/app/(app)/courses/archived/page';
import NotificationsPage from '@/app/(app)/notifications/page';
import SettingsPage from '@/app/(app)/settings/page';
import UsersPage from '@/app/(app)/teacher/users/page';
import JobsPage from '@/app/(app)/teacher/jobs/page';
import SignUpDomainsPage from '@/app/(app)/teacher/sign-up/page';
import EmailPage from '@/app/(app)/teacher/email/page';
import StoragePage from '@/app/(app)/teacher/storage/page';
import FeedbackPage from '@/app/(app)/admin/feedback/page';
import AdminDashboardPage from '@/app/(app)/admin/dashboard/page';
import StudentGradesPage from '@/app/(app)/teacher/courses/[courseId]/students/[studentId]/grades/page';
import CourseAnalyticsPage from '@/app/(app)/teacher/courses/[courseId]/analytics/page';
import ProgressOverviewPage from '@/app/(app)/ta/courses/[courseId]/assignments/[assignmentId]/progress-overview/page';
import SimilarityPage from '@/app/(app)/teacher/courses/[courseId]/assignments/[assignmentId]/similarity/page';
import AssignmentAnalyticsPage from '@/app/(app)/teacher/courses/[courseId]/assignments/[assignmentId]/analytics/page';
import StepAnalyticsPage from '@/app/(app)/teacher/courses/[courseId]/assignments/[assignmentId]/analytics/steps/[stepId]/page';
import LiveGradingPage from '@/app/(app)/teacher/courses/[courseId]/assignments/[assignmentId]/live-grading/page';
import AssignmentRunsPage from '@/app/(app)/teacher/courses/[courseId]/assignments/[assignmentId]/grading-runs/page';
import GraderPage from '@/app/(app)/teacher/grader/page';
import CourseGraderPage from '@/app/(app)/courses/[id]/grader/page';
import AssignmentGraderPage from '@/app/(app)/teacher/courses/[courseId]/assignments/[assignmentId]/grader/page';
import StepGraderPage from '@/app/(app)/ta/courses/[courseId]/assignments/[assignmentId]/grading/[stepId]/page';
import GradingRunsPage from '@/app/(app)/teacher/grading-runs/page';
import GradingRunPage from '@/app/(app)/teacher/grading-runs/[runId]/page';
import SubmissionPage from '@/app/(app)/teacher/submissions/[submissionId]/page';
import NewGraderConfigPage from '@/app/(app)/teacher/grader-configs/new/page';
import EditGraderConfigPage from '@/app/(app)/teacher/grader-configs/[configId]/edit/page';
import ImageBuildPage from '@/app/(app)/teacher/grader-configs/[configId]/builds/[buildId]/page';
import UserPage from '@/app/(app)/teacher/users/[userId]/page';
import JobPage from '@/app/(app)/teacher/jobs/[jobKey]/page';
import UserStoragePage from '@/app/(app)/teacher/storage/users/[userId]/page';
import LogsPage from '@/app/(app)/teacher/logs/page';
import RequestLogPage from '@/app/(app)/teacher/logs/requests/[requestLogId]/page';
import PerformancePage from '@/app/(app)/teacher/performance/page';
import { clearSharedRequests } from './api/sharedRequest';
import { prefetchPageData } from './prefetchPageData';

vi.mock('next/navigation', () => {
  const router = { push: vi.fn(), replace: vi.fn() };
  return {
    useRouter: () => router,
    useParams: () => ({
      id: '1',
      courseId: '1',
      assignmentId: '3',
      stepId: '4',
      studentId: '5',
      buildId: '6',
      configId: '7',
      submissionId: '8',
      runId: '9',
      requestLogId: '11',
      userId: '2',
      jobKey: 'prune-old-logs',
    }),
    usePathname: () => '/',
    useSearchParams: () => new URLSearchParams(),
  };
});
vi.mock('./api/connectivity', () => ({ reportApiReachable: vi.fn(), reportPossibleOutage: vi.fn() }));

const COURSE = { id: 1, title: 'Algorithms', role: 'TEACHER' };
const DISTRIBUTION = { summary: null, bins: [] };
const ACTIVITY = { bucketDays: 1, days: [], weekHours: [] };
const CORRELATION = { r: null, count: 0 };
const PAGE = { page: 1, total: 0, totalPages: 1, items: [] };
const SUBMISSION = { status: 'GRADED', submissionId: 8, studentName: 'Sam', courseId: 1, assignmentId: 3, stepId: 4 };
const STORAGE = {
  user: { id: 1, email: 'a@example.com' },
  owned: {},
  own: {},
  images: [],
  labs: [],
  courses: [],
  assignments: [],
};
const CONFIG = {
  id: 7,
  canEdit: true,
  isSystemDefault: true,
  name: 'Python',
  image: 'python:3',
  inputFilePath: '',
  outputFilePath: '',
  studentDir: '',
  graderDir: '',
  textAnswerFileName: '',
  command: '',
  workingDir: '',
};
const ANSWERS: Record<string, unknown> = {
  '/api/admin/sign-up': { enforced: true, mailConfigured: true, domains: [] },
  '/api/app-shell': { user: { id: 1, email: 'a@example.com', roles: ['TEACHER', 'PLATFORM_ADMIN'] }, courses: [COURSE], archivedCourseCount: 0, feedbackEnabled: false },
  '/api/courses/1': COURSE,
  '/api/courses/1/mute': { muted: false },
  '/api/assignments/3/analytics': {
    assignment: { id: 3, title: 'Sorting', courseTitle: 'Algorithms' },
    grades: DISTRIBUTION,
    finishedGrades: DISTRIBUTION,
    minutes: null,
    steps: [],
    students: [],
    activity: ACTIVITY,
    leadVsGrade: CORRELATION,
    minutesVsGrade: CORRELATION,
    attemptsVsGrade: CORRELATION,
    insights: [],
  },
  '/api/steps/4/analytics': {
    assignment: { id: 3, title: 'Sorting', courseTitle: 'Algorithms' },
    step: { id: 4, order: 1, errorCount: 0 },
    firstGrades: DISTRIBUTION,
    finalGrades: DISTRIBUTION,
    attemptBars: [],
    attemptProgress: [],
    minutesBins: [],
    retryGap: null,
    gradingWait: null,
    minutesVsGrade: CORRELATION,
    errors: [],
    feedback: [],
    activity: ACTIVITY,
    students: [],
  },
  '/api/courses/1/analytics': {
    courseTitle: 'Algorithms',
    grades: DISTRIBUTION,
    assignments: [],
    students: [],
    activity: ACTIVITY,
    minutesVsGrade: CORRELATION,
  },
  '/api/assignments/students/5/progress': { student: { id: 5, email: 's@example.com' }, items: [] },
  '/api/similarity/assignments/3/groups': PAGE,
  '/api/similarity/assignments/3/summary': { steps: [], openCount: 0 },
  '/api/grader-queue': { items: [], nextCursor: null, totals: { needsGrading: 0, graded: 0 }, first: null },
  '/api/assignments/3/live-grading': { serverTime: '2026-01-01T00:00:00Z', submissions: [], cooldowns: [] },
  '/api/grading-runs': { items: [], nextCursor: null },
  '/api/grading-runs/summary': {
    counts: { queued: 0, running: 0, graded: 0, error: 0, total: 0 },
    failingSteps: [],
  },
  '/api/grading-runs/health': { workersOnline: 1, queued: 0, running: 0, oldestQueuedAt: null },
  '/api/grading-runs/9': { ...SUBMISSION, id: 9, trigger: 'SUBMISSION', submissionRuns: [] },
  '/api/grading-runs/submissions/8': { ...SUBMISSION, id: 8, runs: [], attempts: [] },
  '/api/admin/jobs/prune-old-logs': { key: 'prune-old-logs', name: 'Delete old logs', upcomingRuns: [], lastRun: null },
  '/api/admin/jobs/prune-old-logs/runs': PAGE,
  '/api/admin/logs/requests': { items: [], nextCursor: null },
  '/api/admin/logs/requests/11': { id: 11, method: 'GET', path: '/', statusCode: 200, durationMs: 1, slowestQueries: [], logs: [], totalLogs: 0 },
  '/api/admin/logs/app': { items: [], nextCursor: null },
  '/api/admin/logs/settings': { requestLogMode: 'ERRORS', logRetentionDays: 30, slowRequestMs: 1000 },
  '/api/admin/performance/requests': { summary: { count: 0, slowCount: 0, flaggedCount: 0, errorCount: 0 }, bucketSeconds: 900, buckets: [], slowRequestMs: 1000, limits: null },
  '/api/admin/performance/server': { redisReachable: true, bucketSeconds: 900, buckets: [] },
  '/api/users': { ...PAGE, counts: { all: 0 } },
  '/api/users/2': { id: 2, email: 'b@example.com', roles: ['TEACHER'] },
  '/api/courses/platform-totals': { current: 0, archived: 0 },
  '/api/grader-image-builds/6': { id: 6, status: 'READY', image: 'python:3', steps: [] },
  '/api/courses/1/member/count': { students: 0, teachingAssistants: 0 },
  '/api/assignments/3': { id: 3, title: 'Sorting', course: COURSE },
  '/api/assignments/progress': { items: [], latestFeedback: null },
  '/api/grader-queue/counts': { needsGrading: 0, steps: [] },
  '/api/steps/progress': { steps: [] },
  '/api/grader-configs/limits': { images: [] },
  '/api/grader-configs': [CONFIG],
  '/api/grader-configs/check-confirmations': PAGE,
  '/api/grader-configs/7': CONFIG,
  '/api/grader-configs/7/usage': { page: 1, total: 0, totalPages: 1, items: [] },
  '/api/grader-configs/7/builds': { page: 1, total: 0, totalPages: 1, steps: [], unfinished: false },
  '/api/transfer/options': { courses: [], configs: [], labs: [] },
  '/api/storage/me': STORAGE,
  '/api/admin/storage/users/2': STORAGE,
  '/api/admin/storage': {
    files: { categories: [] },
    docker: { categories: [] },
    database: { tables: [] },
    images: [],
    owners: [],
    labs: [],
    courses: [],
  },
  '/api/notifications': { items: [], nextBefore: null },
  '/api/notifications/preferences': { preferences: [] },
  '/api/teacher-overview/people': { people: [], invites: [] },
  '/api/teacher-overview/dashboard': {
    courses: [],
    assignments: [],
    completion: [],
    needsGrading: 0,
    runGroups: [],
    runCounts: { total: 0, running: 0, queued: 0, error: 0 },
    graderConfigs: [],
    graderConfigCount: 0,
  },
};

/** The layout of these checks who may open the course, which reads it. */
const COURSE_PAGE = /^\/(teacher|ta|student)\/courses\/\d/;

/** Every request so far is answered and shown. */
const settled = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 50)));

describe('prefetchPageData', () => {
  let requests: string[];
  beforeEach(() => {
    requests = [];
    clearSharedRequests();
    // jsdom has no layout
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
      }
    );
    Element.prototype.scrollTo = vi.fn();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: Request) => {
        const url = new URL(input.url, 'http://localhost');
        // Time ranges end now, which is a little later for each request
        for (const name of ['from', 'to']) if (url.searchParams.has(name)) url.searchParams.set(name, 'now');
        requests.push(url.pathname + url.search);
        return new Response(JSON.stringify(ANSWERS[url.pathname] ?? []));
      })
    );
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  // Asking for something the page doesn't, or with other arguments, would load it for nothing
  it.each<[string, ComponentType]>([
    ['/teacher/dashboard', TeacherDashboardPage],
    ['/teacher/students', TeacherStudentsPage],
    ['/teacher/assignments', TeacherAssignmentsPage],
    ['/student/dashboard', StudentDashboardPage],
    ['/teacher/courses/1', TeacherCoursePage],
    ['/ta/courses/1', TaCoursePage],
    ['/student/courses/1', StudentCoursePage],
    ['/teacher/courses/1/students', TeacherRosterPage],
    ['/teacher/courses/1/assignments/3', TeacherAssignmentPage],
    ['/teacher/playground', PlaygroundPage],
    ['/teacher/playground/agents', AgentsPage],
    ['/teacher/grader-configs', GraderConfigsPage],
    ['/teacher/grader-configs/7', GraderConfigPage],
    ['/teacher/transfer', TransferPage],
    ['/teacher/storage/mine', MyStoragePage],
    ['/courses/archived', ArchivedCoursesPage],
    ['/notifications', NotificationsPage],
    ['/settings', SettingsPage],
    ['/teacher/users', UsersPage],
    ['/teacher/jobs', JobsPage],
    ['/teacher/email', EmailPage],
    ['/teacher/sign-up', SignUpDomainsPage],
    ['/teacher/storage', StoragePage],
    ['/admin/feedback', FeedbackPage],
    ['/teacher/courses/1/students/5/grades', StudentGradesPage],
    ['/teacher/courses/1/analytics', CourseAnalyticsPage],
    ['/ta/courses/1/assignments/3/progress-overview', ProgressOverviewPage],
    ['/teacher/courses/1/assignments/3/similarity', SimilarityPage],
    ['/teacher/courses/1/assignments/3/analytics', AssignmentAnalyticsPage],
    ['/teacher/courses/1/assignments/3/analytics/steps/4', StepAnalyticsPage],
    ['/teacher/grader-configs/new', NewGraderConfigPage],
    ['/teacher/grader-configs/7/edit', EditGraderConfigPage],
    ['/teacher/grader-configs/7/builds/6', ImageBuildPage],
    ['/teacher/users/2', UserPage],
    ['/teacher/jobs/prune-old-logs', JobPage],
    ['/teacher/storage/users/2', UserStoragePage],
    ['/teacher/logs/requests/11', RequestLogPage],
  ])('asks for just what %s then uses', async (href, Page) => {
    const { unmount } = render(<Page />);
    await screen.findAllByRole('heading');
    await settled();
    const own = [...requests].sort();
    unmount();

    requests = [];
    clearSharedRequests();
    prefetchPageData(href);
    await settled();
    // The course is also read by the check of who may open its pages
    const forGuard = COURSE_PAGE.test(href) ? ['/api/courses/1'] : [];
    expect([...requests].sort()).toEqual([...new Set([...own, ...forGuard])].sort());

    requests = [];
    render(<Page />);
    await screen.findAllByRole('heading');
    await settled();
    expect(requests).toEqual([]);
  });

  // They show what was fetched ahead, then ask once more for what changed since
  it.each<[string, ComponentType]>([
    ['/admin/dashboard', AdminDashboardPage],
    ['/teacher/courses/1/assignments/3/grading-runs', AssignmentRunsPage],
    ['/teacher/courses/1/assignments/3/live-grading', LiveGradingPage],
    ['/teacher/grader', GraderPage],
    ['/courses/1/grader', CourseGraderPage],
    ['/teacher/courses/1/assignments/3/grader', AssignmentGraderPage],
    ['/ta/courses/1/assignments/3/grading/4', StepGraderPage],
    ['/teacher/grading-runs', GradingRunsPage],
    ['/teacher/grading-runs/9', GradingRunPage],
    ['/teacher/submissions/8', SubmissionPage],
    ['/teacher/logs', LogsPage],
    ['/teacher/performance', PerformancePage],
  ])('shows %s at once, then refreshes it', async (href, Page) => {
    const { unmount } = render(<Page />);
    await settled();
    const own = [...requests].sort();
    unmount();

    requests = [];
    clearSharedRequests();
    prefetchPageData(href);
    await settled();
    expect(new Set(requests)).toEqual(new Set([...own, ...(COURSE_PAGE.test(href) ? ['/api/courses/1'] : [])]));

    requests = [];
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    render(<Page />);
    await act(async () => {
      for (let tick = 0; tick < 50; tick++) await null;
    });
    expect(requests).toEqual([]);

    await act(() => vi.advanceTimersByTimeAsync(50));
    expect(requests).not.toEqual([]);
    expect(own).toEqual(expect.arrayContaining(requests));
    expect(new Set(requests).size).toBe(requests.length);
  });

  it('leaves other pages alone', async () => {
    prefetchPageData('/feedback');
    prefetchPageData('/teacher/playground/agents/unknown');
    prefetchPageData('/teacher/courses/abc');
    await settled();
    expect(requests).toEqual([]);
  });
});
