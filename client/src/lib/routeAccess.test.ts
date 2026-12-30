import { describe, expect, it } from 'vitest';
import { dashboardPathFor, isStaffAccount, rolesForRoute, type AccountRole } from './routeAccess';

const mayOpen = (roles: AccountRole[], path: string) =>
  rolesForRoute(path)?.some((role) => roles.includes(role)) ?? true;

const MONITORING = [
  '/teacher/grader-configs',
  '/teacher/grader-configs/7',
  '/teacher/jobs/prune-old-logs',
  '/teacher/logs/requests/3',
  '/teacher/performance',
  '/teacher/storage',
  '/teacher/storage/users/2',
  '/admin/feedback',
];
const ADMIN_ONLY = ['/admin/dashboard', '/teacher/users', '/teacher/email', '/teacher/sign-up'];

describe('platform viewers', () => {
  const student: AccountRole[] = ['STUDENT', 'PLATFORM_VIEWER'];
  const teacher: AccountRole[] = ['TEACHER', 'PLATFORM_VIEWER'];

  it.each(MONITORING)('may open %s', (path) => {
    expect(mayOpen(student, path)).toBe(true);
    expect(mayOpen(teacher, path)).toBe(true);
    expect(mayOpen(['PLATFORM_ADMIN'], path)).toBe(true);
    expect(mayOpen(['STUDENT'], path)).toBe(false);
  });

  it.each(ADMIN_ONLY)('may not open %s', (path) => {
    expect(mayOpen(student, path)).toBe(false);
    expect(mayOpen(teacher, path)).toBe(false);
  });

  it('keep the pages of the role they were added to, and no others', () => {
    for (const path of ['/teacher/courses/1', '/teacher/grading-runs', '/teacher/grader-configs/new', '/teacher/storage/mine']) {
      expect(mayOpen(student, path)).toBe(false);
      expect(mayOpen(teacher, path)).toBe(true);
    }
    expect(mayOpen(student, '/student/courses/1')).toBe(true);
    expect(isStaffAccount(student)).toBe(false);
    expect(dashboardPathFor(student)).toBe('/student/dashboard');
    expect(dashboardPathFor(teacher)).toBe('/teacher/dashboard');
  });
});
