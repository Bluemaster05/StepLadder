/** An account-wide role in the access token. Course roles (TA or student) aren't in it. */
export type AccountRole = 'STUDENT' | 'TEACHER' | 'PLATFORM_VIEWER' | 'PLATFORM_ADMIN';

const ACCOUNT_ROLES: AccountRole[] = ['STUDENT', 'TEACHER', 'PLATFORM_VIEWER', 'PLATFORM_ADMIN'];

/** Who may open the platform monitoring pages. Viewers are students or teachers who only read them. */
const PLATFORM_VIEW_ROLES: AccountRole[] = ['PLATFORM_ADMIN', 'PLATFORM_VIEWER'];

/**
 * Which account roles may open each section, most specific first. Teachers only ever see
 * courses they teach, and only student accounts can be a student or TA in a course, so
 * /student and /ta are for student accounts; the API still checks the course role.
 * Platform admins have no courses, so the teacher dashboard and course pages are for
 * teachers; an admin who also teaches matches through TEACHER.
 */
const ROUTE_ROLES: { prefix: string; roles: AccountRole[] }[] = [
  { prefix: '/teacher/logs', roles: PLATFORM_VIEW_ROLES },
  { prefix: '/teacher/performance', roles: PLATFORM_VIEW_ROLES },
  { prefix: '/teacher/users', roles: ['PLATFORM_ADMIN'] },
  { prefix: '/teacher/jobs', roles: PLATFORM_VIEW_ROLES },
  { prefix: '/teacher/email', roles: ['PLATFORM_ADMIN'] },
  { prefix: '/teacher/sign-up', roles: ['PLATFORM_ADMIN'] },
  { prefix: '/teacher/storage/mine', roles: ['TEACHER', 'PLATFORM_ADMIN'] },
  { prefix: '/teacher/storage', roles: PLATFORM_VIEW_ROLES },
  { prefix: '/teacher/grader-configs/new', roles: ['TEACHER', 'PLATFORM_ADMIN'] },
  { prefix: '/teacher/grader-configs', roles: ['TEACHER', ...PLATFORM_VIEW_ROLES] },
  { prefix: '/teacher/dashboard', roles: ['TEACHER'] },
  { prefix: '/teacher/courses', roles: ['TEACHER'] },
  { prefix: '/teacher/assignments', roles: ['TEACHER'] },
  { prefix: '/teacher/students', roles: ['TEACHER'] },
  { prefix: '/teacher/playground', roles: ['TEACHER'] },
  { prefix: '/teacher/transfer', roles: ['TEACHER'] },
  { prefix: '/teacher', roles: ['TEACHER', 'PLATFORM_ADMIN'] },
  { prefix: '/admin/feedback', roles: PLATFORM_VIEW_ROLES },
  { prefix: '/admin', roles: ['PLATFORM_ADMIN'] },
  { prefix: '/student', roles: ['STUDENT'] },
  { prefix: '/ta', roles: ['STUDENT'] },
];

/** Whether the account may open the platform monitoring pages: platform admins and viewers. */
export function canViewPlatform(roles: readonly string[]): boolean {
  return PLATFORM_VIEW_ROLES.some((role) => roles.includes(role));
}

/** Whether the account can use the teacher pages: teachers and platform admins. */
export function isStaffAccount(roles: readonly string[]): boolean {
  return roles.includes('TEACHER') || roles.includes('PLATFORM_ADMIN');
}

/**
 * Where "Dashboard" goes for an account. A teacher who is also an admin gets the teacher
 * one; an admin who doesn't teach has no courses, so gets the admin one.
 */
export function dashboardPathFor(roles: readonly string[]): string {
  if (roles.includes('TEACHER')) return '/teacher/dashboard';
  if (roles.includes('PLATFORM_ADMIN')) return '/admin/dashboard';
  return '/student/dashboard';
}

/** Sections any signed-in user can open; these pages work out the role themselves. */
const SHARED_PREFIXES = ['/dashboard', '/courses', '/assignments', '/settings', '/notifications', '/feedback'];

function isUnder(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

/** Whether `pathname` is a page for signed-in users at all. */
export function isSignedInRoute(pathname: string): boolean {
  return (
    SHARED_PREFIXES.some((prefix) => isUnder(pathname, prefix)) ||
    ROUTE_ROLES.some(({ prefix }) => isUnder(pathname, prefix))
  );
}

/** The roles that may open `pathname`, or null when any signed-in user may. */
export function rolesForRoute(pathname: string): AccountRole[] | null {
  return ROUTE_ROLES.find(({ prefix }) => isUnder(pathname, prefix))?.roles ?? null;
}

/**
 * The roles in an access token, read without checking its signature. That is enough to
 * decide which pages to show: the API verifies the token on every call, so a forged
 * token gets nothing but 403s. Null when there is no token or it can't be read.
 */
export function rolesFromAccessToken(token: string | undefined): AccountRole[] | null {
  const payload = token?.split('.')[1];
  if (!payload) return null;
  try {
    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/');
    const claims: unknown = JSON.parse(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')));
    if (typeof claims !== 'object' || claims === null) return null;
    // Tokens issued before accounts could have several roles carry a single `role`
    const claimed: unknown[] =
      'roles' in claims && Array.isArray(claims.roles)
        ? claims.roles
        : 'role' in claims
          ? [claims.role]
          : [];
    const roles = ACCOUNT_ROLES.filter((r) => claimed.includes(r));
    return roles.length > 0 ? roles : null;
  } catch {
    return null;
  }
}
