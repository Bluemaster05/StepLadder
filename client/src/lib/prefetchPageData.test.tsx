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
import SettingsPage from '@/app/(app)/settings/page';
import UsersPage from '@/app/(app)/teacher/users/page';
import JobsPage from '@/app/(app)/teacher/jobs/page';
import EmailPage from '@/app/(app)/teacher/email/page';
import StoragePage from '@/app/(app)/teacher/storage/page';
import FeedbackPage from '@/app/(app)/admin/feedback/page';
import { clearSharedRequests } from './api/sharedRequest';
import { prefetchPageData } from './prefetchPageData';

vi.mock('next/navigation', () => {
  const router = { push: vi.fn(), replace: vi.fn() };
  return {
    useRouter: () => router,
    useParams: () => ({ courseId: '1', assignmentId: '3', configId: '7' }),
    usePathname: () => '/',
    useSearchParams: () => new URLSearchParams(),
  };
});
vi.mock('./api/connectivity', () => ({ reportApiReachable: vi.fn(), reportPossibleOutage: vi.fn() }));

const COURSE = { id: 1, title: 'Algorithms', role: 'TEACHER' };
const ANSWERS: Record<string, unknown> = {
  '/api/app-shell': { user: { id: 1, email: 'a@example.com', roles: ['TEACHER', 'PLATFORM_ADMIN'] }, courses: [COURSE], archivedCourseCount: 0, feedbackEnabled: false },
  '/api/courses/1': COURSE,
  '/api/courses/1/member/count': { students: 0, teachingAssistants: 0 },
  '/api/assignments/3': { id: 3, title: 'Sorting', course: COURSE },
  '/api/assignments/progress': { items: [], latestFeedback: null },
  '/api/grader-queue/counts': { needsGrading: 0, steps: [] },
  '/api/steps/progress': { steps: [] },
  '/api/grader-configs/limits': { images: [] },
  '/api/grader-configs/7': {
    id: 7,
    name: 'Python',
    image: 'python:3',
    inputFilePath: '',
    outputFilePath: '',
    studentDir: '',
    graderDir: '',
    textAnswerFileName: '',
    command: '',
    workingDir: '',
  },
  '/api/grader-configs/7/usage': { page: 1, total: 0, totalPages: 1, items: [] },
  '/api/grader-configs/7/builds': { page: 1, total: 0, totalPages: 1, steps: [], unfinished: false },
  '/api/transfer/options': { courses: [], configs: [], labs: [] },
  '/api/storage/me': {
    user: { id: 1, email: 'a@example.com' },
    owned: {},
    own: {},
    images: [],
    labs: [],
    courses: [],
    assignments: [],
  },
  '/api/admin/storage': {
    files: { categories: [] },
    docker: { categories: [] },
    database: { tables: [] },
    images: [],
    owners: [],
    labs: [],
    courses: [],
  },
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

/** Every request so far is answered and shown. */
const settled = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 50)));

describe('prefetchPageData', () => {
  let requests: string[];
  beforeEach(() => {
    requests = [];
    clearSharedRequests();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: Request) => {
        const url = new URL(input.url, 'http://localhost');
        requests.push(url.pathname + url.search);
        return new Response(JSON.stringify(ANSWERS[url.pathname] ?? []));
      })
    );
  });
  afterEach(() => vi.unstubAllGlobals());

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
    ['/settings', SettingsPage],
    ['/teacher/users', UsersPage],
    ['/teacher/jobs', JobsPage],
    ['/teacher/email', EmailPage],
    ['/teacher/storage', StoragePage],
    ['/admin/feedback', FeedbackPage],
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
    const forGuard = /\/courses\/\d/.test(href) ? ['/api/courses/1'] : [];
    expect([...requests].sort()).toEqual([...new Set([...own, ...forGuard])].sort());

    requests = [];
    render(<Page />);
    await screen.findAllByRole('heading');
    await settled();
    expect(requests).toEqual([]);
  });

  it('leaves other pages alone', async () => {
    prefetchPageData('/teacher/grading-runs');
    prefetchPageData('/teacher/courses/1/assignments/3/grader');
    await settled();
    expect(requests).toEqual([]);
  });
});
