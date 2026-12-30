export enum Role {
  STUDENT = 'STUDENT',
  TEACHER = 'TEACHER',
  /** Added to a student or teacher: sees the platform monitoring pages, changes nothing */
  PLATFORM_VIEWER = 'PLATFORM_VIEWER',
  PLATFORM_ADMIN = 'PLATFORM_ADMIN',
}

/** Anything that carries account roles: a User or a JwtPayload. */
export interface HasRoles {
  roles: readonly Role[];
}

const ROLE_ORDER = Object.values(Role);

/**
 * The role sets an account may have. A teacher may also be a platform admin, and a student or
 * teacher may also be a platform viewer. An admin can already see everything a viewer can, so
 * those two never go together; every other combination is refused. Each set is in enum order, the order roles are stored in.
 */
export const ALLOWED_ROLE_SETS: readonly (readonly Role[])[] = [
  [Role.STUDENT],
  [Role.TEACHER],
  [Role.PLATFORM_ADMIN],
  [Role.TEACHER, Role.PLATFORM_ADMIN],
  [Role.STUDENT, Role.PLATFORM_VIEWER],
  [Role.TEACHER, Role.PLATFORM_VIEWER],
];

/** Who may read the platform monitoring pages: see canViewPlatform */
export const PLATFORM_VIEW_ROLES: readonly Role[] = [
  Role.PLATFORM_ADMIN,
  Role.PLATFORM_VIEWER,
];

export function isRole(value: unknown): value is Role {
  return ROLE_ORDER.some((role) => role === value);
}

/** The roles deduplicated and in enum order, or null when that set isn't allowed. */
export function normalizeRoles(roles: readonly Role[]): Role[] | null {
  const sorted = ROLE_ORDER.filter((role) => roles.includes(role));
  const allowed = ALLOWED_ROLE_SETS.some(
    (set) =>
      set.length === sorted.length && set.every((r, i) => r === sorted[i]),
  );
  return allowed ? sorted : null;
}

export function hasRole(user: HasRoles, role: Role): boolean {
  return user.roles.includes(role);
}

export function hasAnyRole(user: HasRoles, ...roles: Role[]): boolean {
  return roles.some((role) => user.roles.includes(role));
}

/** Whether the user may read platform-wide monitoring data. Changing anything needs PLATFORM_ADMIN. */
export function canViewPlatform(user: HasRoles): boolean {
  return hasAnyRole(user, ...PLATFORM_VIEW_ROLES);
}

/**
 * A platform admin who doesn't teach. Admin-only rules (no course content, the submit
 * exemptions) use this, so a teacher who is also an admin is treated as a teacher in
 * their own courses.
 */
export function isAdminOnly(user: HasRoles): boolean {
  return hasRole(user, Role.PLATFORM_ADMIN) && !hasRole(user, Role.TEACHER);
}
