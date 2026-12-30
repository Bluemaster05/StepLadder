import { describe, it, expect } from 'vitest';
import { hasAnyRole, hasRole, isRole, normalizeRoles, Role } from './role.enum';

describe('role helpers', () => {
  describe('normalizeRoles', () => {
    it.each([
      [[Role.STUDENT]],
      [[Role.TEACHER]],
      [[Role.PLATFORM_ADMIN]],
      [[Role.TEACHER, Role.PLATFORM_ADMIN]],
      [[Role.STUDENT, Role.PLATFORM_VIEWER]],
      [[Role.TEACHER, Role.PLATFORM_VIEWER]],
    ])('allows %j', (roles) => {
      expect(normalizeRoles(roles)).toEqual(roles);
    });

    it('puts teacher and admin in enum order and drops duplicates', () => {
      expect(
        normalizeRoles([Role.PLATFORM_ADMIN, Role.TEACHER, Role.TEACHER]),
      ).toEqual([Role.TEACHER, Role.PLATFORM_ADMIN]);
    });

    it.each([
      [[]],
      [[Role.STUDENT, Role.TEACHER]],
      [[Role.STUDENT, Role.PLATFORM_ADMIN]],
      [[Role.STUDENT, Role.TEACHER, Role.PLATFORM_ADMIN]],
      [[Role.PLATFORM_VIEWER]],
      [[Role.PLATFORM_VIEWER, Role.PLATFORM_ADMIN]],
      [[Role.TEACHER, Role.PLATFORM_VIEWER, Role.PLATFORM_ADMIN]],
      [[Role.STUDENT, Role.TEACHER, Role.PLATFORM_VIEWER]],
    ])('refuses %j', (roles) => {
      expect(normalizeRoles(roles)).toBeNull();
    });
  });

  it('hasRole and hasAnyRole look at every role the user has', () => {
    const user = { roles: [Role.TEACHER, Role.PLATFORM_ADMIN] };
    expect(hasRole(user, Role.TEACHER)).toBe(true);
    expect(hasRole(user, Role.PLATFORM_ADMIN)).toBe(true);
    expect(hasRole(user, Role.STUDENT)).toBe(false);
    expect(hasAnyRole(user, Role.STUDENT, Role.PLATFORM_ADMIN)).toBe(true);
    expect(hasAnyRole(user, Role.STUDENT)).toBe(false);
  });

  it('isRole accepts only role names', () => {
    expect(isRole('TEACHER')).toBe(true);
    expect(isRole('teacher')).toBe(false);
    expect(isRole(undefined)).toBe(false);
  });
});
