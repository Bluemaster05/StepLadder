import { Test, TestingModule } from '@nestjs/testing';
import {
  BadRequestException,
  ConflictException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  EntityManager,
  UniqueConstraintViolationException,
} from '@mikro-orm/postgresql';
import * as argon2 from 'argon2';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import { UsersService } from './users.service';
import { User } from './entities/user.entity';
import { Course } from '../courses/entities/course.entity';
import { RefreshTokensService } from '../auth/refresh-tokens.service';
import { Role } from './enums/role.enum';
import { claimCourseInvites } from '../courses/claimCourseInvites';
import { CourseInvite } from '../courses/entities/course-invite.entity';
import { AccountEmailsService } from '../auth/account-emails.service';
import {
  asEntityManager,
  createMockEntityManager,
  type MockEntityManager,
} from '../test-utils/mock-entity-manager';

vi.mock('../courses/claimCourseInvites', () => ({
  claimCourseInvites: vi.fn().mockResolvedValue(0),
}));

vi.mock('argon2', () => ({
  hash: vi.fn(),
  verify: vi.fn(),
}));

describe('UsersService', () => {
  let service: UsersService;
  let em: MockEntityManager;
  const refreshTokensService = { revokeAllForUser: vi.fn() };
  const accountEmails = {
    sendVerification: vi.fn(),
    sendSetPassword: vi.fn(),
  };

  const makeUser = (overrides: Partial<User> = {}): User =>
    Object.assign(new User(), {
      id: 1,
      email: 'student@example.com',
      roles: [Role.STUDENT],
      hashedPassword: 'old-hash',
      emailVerifiedAt: new Date(),
      ...overrides,
    });

  beforeEach(async () => {
    vi.clearAllMocks();
    refreshTokensService.revokeAllForUser
      .mockReset()
      .mockResolvedValue(undefined);
    vi.mocked(argon2.hash).mockResolvedValue('hashed-pw');
    em = createMockEntityManager();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        { provide: EntityManager, useValue: asEntityManager(em) },
        { provide: RefreshTokensService, useValue: refreshTokensService },
        { provide: AccountEmailsService, useValue: accountEmails },
      ],
    }).compile();

    service = module.get<UsersService>(UsersService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  const newUser = (email: string, roles: Role[]) => ({
    email,
    password: 'secret123',
    firstName: 'Ada',
    lastName: 'Lovelace',
    roles,
  });

  describe('create', () => {
    it('hashes the password, persists and returns the new user', async () => {
      em.findOne.mockResolvedValue(null);

      const result = await service.create(
        newUser('new@example.com', [Role.STUDENT]),
      );

      expect(argon2.hash).toHaveBeenCalledWith('secret123');
      expect(em.findOne).toHaveBeenCalledWith(User, {
        email: 'new@example.com',
      });
      expect(em.create).toHaveBeenCalledWith(User, {
        email: 'new@example.com',
        firstName: 'Ada',
        lastName: 'Lovelace',
        roles: [Role.STUDENT],
        hashedPassword: 'hashed-pw',
        emailVerifiedAt: null,
      });
      expect(em.persist).toHaveBeenCalledWith(result);
      expect(em.flush).toHaveBeenCalledTimes(1);
      expect(result).toEqual({
        email: 'new@example.com',
        firstName: 'Ada',
        lastName: 'Lovelace',
        roles: [Role.STUDENT],
        hashedPassword: 'hashed-pw',
        emailVerifiedAt: null,
      });
    });

    it('stores the email lowercased and trimmed', async () => {
      const result = await service.create(
        newUser('  New@Example.COM ', [Role.STUDENT]),
      );
      expect(em.findOne).toHaveBeenCalledWith(User, {
        email: 'new@example.com',
      });
      expect(result.email).toBe('new@example.com');
    });

    it('claims course invites for the new account in the same transaction', async () => {
      const result = await service.create(
        newUser('new@example.com', [Role.STUDENT]),
      );
      expect(em.transactional).toHaveBeenCalledTimes(1);
      expect(claimCourseInvites).toHaveBeenCalledWith(em, result, {
        dropIfNotStudent: true,
      });
    });

    it('emails a verification link to a new account with a password', async () => {
      const result = await service.create(
        newUser('new@example.com', [Role.STUDENT]),
      );
      expect(accountEmails.sendVerification).toHaveBeenCalledWith(result);
      expect(accountEmails.sendSetPassword).not.toHaveBeenCalled();
    });

    it('emails a link to choose a password when none is given, naming the admin', async () => {
      em.findOne
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(
          makeUser({ id: 9, firstName: 'Grace', lastName: 'Hopper' }),
        );
      const withoutPassword = {
        ...newUser('new@example.com', [Role.TEACHER]),
        password: undefined,
      };
      const result = await service.create(withoutPassword, {
        createdBy: {
          id: 9,
          email: 'admin@example.com',
          roles: [Role.PLATFORM_ADMIN],
        },
      });
      // A random password nobody knows until they choose theirs
      expect(vi.mocked(argon2.hash).mock.calls[0][0]).toEqual(
        expect.any(String),
      );
      expect(accountEmails.sendSetPassword).toHaveBeenCalledWith(
        result,
        'Grace Hopper',
      );
      expect(accountEmails.sendVerification).not.toHaveBeenCalled();
    });

    it('sends nothing and marks the email verified when told it already is', async () => {
      await service.create(newUser('new@example.com', [Role.TEACHER]), {
        emailVerified: true,
      });
      expect(em.create).toHaveBeenCalledWith(
        User,
        expect.objectContaining({ emailVerifiedAt: expect.any(Date) as Date }),
      );
      expect(accountEmails.sendVerification).not.toHaveBeenCalled();
    });

    it('never stores the plain-text password', async () => {
      await service.create(newUser('new@example.com', [Role.STUDENT]));
      expect(JSON.stringify(em.create.mock.calls)).not.toContain('secret123');
    });

    it('throws Conflict for a duplicate email and does not persist', async () => {
      em.findOne.mockResolvedValue(makeUser({ email: 'dup@example.com' }));

      await expect(
        service.create(newUser('dup@example.com', [Role.STUDENT])),
      ).rejects.toThrow(
        new ConflictException('User with email dup@example.com already exists'),
      );
      expect(em.create).not.toHaveBeenCalled();
      expect(em.persist).not.toHaveBeenCalled();
      expect(em.flush).not.toHaveBeenCalled();
    });

    it('turns a unique-email violation into Conflict, for two requests racing past the check', async () => {
      em.flush.mockRejectedValue(
        new UniqueConstraintViolationException(new Error('duplicate key')),
      );
      await expect(
        service.create(newUser('race@example.com', [Role.STUDENT])),
      ).rejects.toThrow(
        new ConflictException(
          'User with email race@example.com already exists',
        ),
      );
    });

    it('propagates flush errors', async () => {
      em.flush.mockRejectedValue(new Error('db down'));
      await expect(
        service.create(newUser('new@example.com', [Role.STUDENT])),
      ).rejects.toThrow('db down');
    });

    it('refuses any role combination other than teacher and admin', async () => {
      await expect(
        service.create(
          newUser('new@example.com', [Role.STUDENT, Role.PLATFORM_ADMIN]),
        ),
      ).rejects.toThrow(BadRequestException);
      expect(em.create).not.toHaveBeenCalled();
    });
  });

  describe('createTeacher', () => {
    it('creates a user with the TEACHER role', async () => {
      const result = await service.createTeacher({
        email: 't@example.com',
        password: 'secret123',
        firstName: 'Ada',
        lastName: 'Lovelace',
      });

      expect(em.create).toHaveBeenCalledWith(User, {
        email: 't@example.com',
        firstName: 'Ada',
        lastName: 'Lovelace',
        roles: [Role.TEACHER],
        hashedPassword: 'hashed-pw',
        emailVerifiedAt: null,
      });
      expect(result).toMatchObject({ roles: [Role.TEACHER] });
    });

    it('also makes the teacher a platform admin when asked', async () => {
      await service.createTeacher({
        email: 't@example.com',
        password: 'secret123',
        firstName: 'Ada',
        lastName: 'Lovelace',
        platformAdmin: true,
      });

      expect(em.create).toHaveBeenCalledWith(
        User,
        expect.objectContaining({
          roles: [Role.TEACHER, Role.PLATFORM_ADMIN],
        }),
      );
    });

    it('throws Conflict when the teacher email is taken', async () => {
      em.findOne.mockResolvedValue(makeUser());
      await expect(
        service.createTeacher({
          email: 'student@example.com',
          password: 'x',
          firstName: 'Ada',
          lastName: 'Lovelace',
        }),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('findAll', () => {
    it('returns every user', async () => {
      const users = [makeUser(), makeUser({ id: 2 })];
      em.findAll.mockResolvedValue(users);

      await expect(service.findAll()).resolves.toBe(users);
      // Last name (or first, when there is none) is a raw key; first name and email break ties
      expect(em.findAll).toHaveBeenCalledWith(User, {
        orderBy: [expect.anything(), { firstName: 'asc' }, { email: 'asc' }],
      });
    });

    it('returns an empty list when there are no users', async () => {
      em.findAll.mockResolvedValue([]);
      await expect(service.findAll()).resolves.toEqual([]);
    });
  });

  describe('findOne', () => {
    it('returns the user', async () => {
      const user = makeUser();
      em.findOne.mockResolvedValue(user);

      await expect(service.findOne(1)).resolves.toBe(user);
      expect(em.findOne).toHaveBeenCalledWith(User, { id: 1 });
    });

    it('throws NotFound when missing', async () => {
      em.findOne.mockResolvedValue(null);
      await expect(service.findOne(99)).rejects.toThrow(
        new NotFoundException('User with id 99 not found'),
      );
    });
  });

  describe('findByEmail', () => {
    it('returns the user', async () => {
      const user = makeUser();
      em.findOne.mockResolvedValue(user);

      await expect(service.findByEmail('student@example.com')).resolves.toBe(
        user,
      );
      expect(em.findOne).toHaveBeenCalledWith(User, {
        email: 'student@example.com',
      });
    });

    it('returns null when missing (no throw)', async () => {
      em.findOne.mockResolvedValue(null);
      await expect(service.findByEmail('x@example.com')).resolves.toBeNull();
    });

    it('matches however the email is capitalized', async () => {
      await service.findByEmail(' Student@Example.com');
      expect(em.findOne).toHaveBeenCalledWith(User, {
        email: 'student@example.com',
      });
    });
  });

  describe('claimCourseInvites', () => {
    it('skips the transaction when the email has no invites', async () => {
      await service.claimCourseInvites(makeUser());
      expect(em.count).toHaveBeenCalledWith(CourseInvite, {
        email: 'student@example.com',
      });
      expect(em.transactional).not.toHaveBeenCalled();
      expect(claimCourseInvites).not.toHaveBeenCalled();
    });

    it('claims in a transaction when there are invites', async () => {
      const user = makeUser();
      em.count.mockResolvedValueOnce(2);
      await service.claimCourseInvites(user);
      expect(em.transactional).toHaveBeenCalledTimes(1);
      expect(claimCourseInvites).toHaveBeenCalledWith(em, user);
    });

    it('ignores another sign-in claiming the same invites at once', async () => {
      em.count.mockResolvedValueOnce(1);
      vi.mocked(claimCourseInvites).mockRejectedValueOnce(
        new UniqueConstraintViolationException(new Error('duplicate key')),
      );
      await expect(
        service.claimCourseInvites(makeUser()),
      ).resolves.toBeUndefined();
    });

    it('logs any other error instead of failing the request', async () => {
      em.count.mockResolvedValueOnce(1);
      vi.mocked(claimCourseInvites).mockRejectedValueOnce(new Error('boom'));
      const logged = vi
        .spyOn(Logger.prototype, 'error')
        .mockImplementation(() => undefined);

      await expect(
        service.claimCourseInvites(makeUser()),
      ).resolves.toBeUndefined();
      expect(logged).toHaveBeenCalledWith(
        'Could not claim course invites for user 1',
        expect.stringContaining('boom'),
      );
      logged.mockRestore();
    });
  });

  describe('updateRoles', () => {
    const admin = {
      id: 100,
      email: 'admin@example.com',
      roles: [Role.PLATFORM_ADMIN],
    };
    const withMemberships = (user: User, count: number) => {
      vi.spyOn(user.courseMemberships, 'loadCount').mockResolvedValue(count);
      return user;
    };

    it('makes a teacher a platform admin too, stored in enum order', async () => {
      const user = withMemberships(makeUser({ roles: [Role.TEACHER] }), 0);
      em.findOne.mockResolvedValue(user);

      const result = await service.updateRoles(
        1,
        [Role.PLATFORM_ADMIN, Role.TEACHER],
        admin,
      );

      expect(result.roles).toEqual([Role.TEACHER, Role.PLATFORM_ADMIN]);
      expect(em.flush).toHaveBeenCalled();
    });

    it('refuses a disallowed combination before loading the user', async () => {
      await expect(
        service.updateRoles(1, [Role.STUDENT, Role.TEACHER], admin),
      ).rejects.toThrow(BadRequestException);
      expect(em.findOne).not.toHaveBeenCalled();
    });

    it('will not let an admin remove their own admin role', async () => {
      em.findOne.mockResolvedValue(
        makeUser({ id: 100, roles: [Role.PLATFORM_ADMIN] }),
      );
      await expect(
        service.updateRoles(100, [Role.TEACHER], admin),
      ).rejects.toThrow(
        new ConflictException('You cannot remove your own platform admin role'),
      );
      expect(em.flush).not.toHaveBeenCalled();
    });

    it('lets an admin who teaches keep admin while changing their own roles', async () => {
      const self = withMemberships(
        makeUser({ id: 100, roles: [Role.PLATFORM_ADMIN] }),
        0,
      );
      em.findOne.mockResolvedValue(self);

      await expect(
        service.updateRoles(100, [Role.TEACHER, Role.PLATFORM_ADMIN], admin),
      ).resolves.toMatchObject({
        roles: [Role.TEACHER, Role.PLATFORM_ADMIN],
      });
    });

    it('refuses to turn a student who is in courses into staff', async () => {
      em.findOne.mockResolvedValue(withMemberships(makeUser(), 2));

      await expect(
        service.updateRoles(1, [Role.TEACHER], admin),
      ).rejects.toThrow(ConflictException);
      expect(em.flush).not.toHaveBeenCalled();
    });

    it("refuses to remove a teacher's role while they still own courses", async () => {
      em.findOne.mockResolvedValue(
        withMemberships(makeUser({ roles: [Role.TEACHER] }), 0),
      );
      em.count.mockResolvedValue(2);

      await expect(
        service.updateRoles(1, [Role.PLATFORM_ADMIN], admin),
      ).rejects.toThrow(
        new ConflictException(
          "Give this teacher's courses to another teacher before removing their teacher role",
        ),
      );
      expect(em.count).toHaveBeenCalledWith(Course, { teacher: 1 });
      expect(em.flush).not.toHaveBeenCalled();
    });

    it('lets a teacher with no courses stop being a teacher', async () => {
      em.findOne.mockResolvedValue(
        withMemberships(
          makeUser({ roles: [Role.TEACHER, Role.PLATFORM_ADMIN] }),
          0,
        ),
      );
      em.count.mockResolvedValue(0);

      await expect(
        service.updateRoles(1, [Role.PLATFORM_ADMIN], admin),
      ).resolves.toMatchObject({ roles: [Role.PLATFORM_ADMIN] });
    });

    it('does not count memberships when the student role is unchanged', async () => {
      const user = makeUser({ roles: [Role.TEACHER] });
      const loadCount = vi.spyOn(user.courseMemberships, 'loadCount');
      em.findOne.mockResolvedValue(user);

      await service.updateRoles(1, [Role.TEACHER, Role.PLATFORM_ADMIN], admin);

      expect(loadCount).not.toHaveBeenCalled();
    });

    it('throws NotFound for an unknown user', async () => {
      em.findOne.mockResolvedValue(null);
      await expect(
        service.updateRoles(5, [Role.TEACHER], admin),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('findRoleOptions', () => {
    const admin = {
      id: 100,
      email: 'admin@example.com',
      roles: [Role.PLATFORM_ADMIN],
    };
    const conflicts = (options: { roles: Role[]; conflict: string | null }[]) =>
      options.map(({ roles, conflict }) => [roles.join('+'), conflict]);

    it('marks every change as allowed for a student in no courses', async () => {
      const user = makeUser();
      vi.spyOn(user.courseMemberships, 'loadCount').mockResolvedValue(0);
      em.findOne.mockResolvedValue(user);

      const options = await service.findRoleOptions(1, admin);

      expect(options).toEqual([
        { roles: [Role.STUDENT], current: true, conflict: null },
        { roles: [Role.TEACHER], current: false, conflict: null },
        { roles: [Role.PLATFORM_ADMIN], current: false, conflict: null },
        {
          roles: [Role.TEACHER, Role.PLATFORM_ADMIN],
          current: false,
          conflict: null,
        },
      ]);
    });

    it('refuses every other role for a student in courses, counting them once', async () => {
      const user = makeUser();
      const loadCount = vi
        .spyOn(user.courseMemberships, 'loadCount')
        .mockResolvedValue(2);
      em.findOne.mockResolvedValue(user);

      const options = await service.findRoleOptions(1, admin);

      const reason =
        'Remove this user from their courses before changing whether they are a student';
      expect(conflicts(options)).toEqual([
        ['STUDENT', null],
        ['TEACHER', reason],
        ['PLATFORM_ADMIN', reason],
        ['TEACHER+PLATFORM_ADMIN', reason],
      ]);
      expect(loadCount).toHaveBeenCalledTimes(1);
    });

    it('refuses dropping the teacher role while they own courses', async () => {
      const user = makeUser({ roles: [Role.TEACHER] });
      vi.spyOn(user.courseMemberships, 'loadCount').mockResolvedValue(0);
      em.findOne.mockResolvedValue(user);
      em.count.mockResolvedValue(3);

      const options = await service.findRoleOptions(1, admin);

      const reason =
        "Give this teacher's courses to another teacher before removing their teacher role";
      expect(conflicts(options)).toEqual([
        ['STUDENT', reason],
        ['TEACHER', null],
        ['PLATFORM_ADMIN', reason],
        ['TEACHER+PLATFORM_ADMIN', null],
      ]);
      expect(em.count).toHaveBeenCalledTimes(1);
    });

    it('refuses the roles that would take away the admin’s own admin role', async () => {
      const self = makeUser({
        id: 100,
        roles: [Role.TEACHER, Role.PLATFORM_ADMIN],
      });
      em.findOne.mockResolvedValue(self);
      em.count.mockResolvedValue(0);

      const options = await service.findRoleOptions(100, admin);

      const reason = 'You cannot remove your own platform admin role';
      expect(conflicts(options)).toEqual([
        ['STUDENT', reason],
        ['TEACHER', reason],
        ['PLATFORM_ADMIN', null],
        ['TEACHER+PLATFORM_ADMIN', null],
      ]);
    });

    it('throws NotFound for an unknown user', async () => {
      em.findOne.mockResolvedValue(null);
      await expect(service.findRoleOptions(5, admin)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('updateName', () => {
    it('changes both names and returns the user', async () => {
      const user = makeUser();
      em.findOne.mockResolvedValue(user);

      await expect(
        service.updateName(1, { firstName: 'Grace', lastName: 'Hopper' }),
      ).resolves.toBe(user);
      expect(user).toMatchObject({ firstName: 'Grace', lastName: 'Hopper' });
      expect(em.flush).toHaveBeenCalledTimes(1);
    });

    it('throws NotFound for an unknown user', async () => {
      em.findOne.mockResolvedValue(null);
      await expect(
        service.updateName(99, { firstName: 'Grace', lastName: 'Hopper' }),
      ).rejects.toThrow(NotFoundException);
      expect(em.flush).not.toHaveBeenCalled();
    });
  });

  describe('updateEmail', () => {
    it('changes the email and returns the user', async () => {
      const user = makeUser();
      em.findOne.mockResolvedValueOnce(user).mockResolvedValueOnce(null);

      await expect(service.updateEmail(1, 'new@example.com')).resolves.toBe(
        user,
      );
      expect(em.findOne).toHaveBeenLastCalledWith(User, {
        email: 'new@example.com',
      });
      expect(user.email).toBe('new@example.com');
      expect(em.flush).toHaveBeenCalledTimes(1);
      // Nobody has shown the new address is theirs yet
      expect(user.emailVerifiedAt).toBeNull();
      expect(accountEmails.sendVerification).toHaveBeenCalledWith(user);
      expect(em.count).not.toHaveBeenCalled();
    });

    it('stores the new email lowercased', async () => {
      const user = makeUser();
      em.findOne.mockResolvedValueOnce(user).mockResolvedValueOnce(null);

      await service.updateEmail(1, 'New@Example.com');
      expect(user.email).toBe('new@example.com');
    });

    it('treats a change of capitals only as no change', async () => {
      const user = makeUser();
      em.findOne.mockResolvedValue(user);

      await service.updateEmail(1, 'Student@Example.com');
      expect(em.flush).not.toHaveBeenCalled();
    });

    it('does nothing when the email is unchanged', async () => {
      const user = makeUser();
      em.findOne.mockResolvedValue(user);

      await expect(service.updateEmail(1, 'student@example.com')).resolves.toBe(
        user,
      );
      expect(em.findOne).toHaveBeenCalledTimes(1);
      expect(em.flush).not.toHaveBeenCalled();
    });

    it('throws Conflict when another user has the email', async () => {
      const user = makeUser();
      em.findOne
        .mockResolvedValueOnce(user)
        .mockResolvedValueOnce(makeUser({ id: 2, email: 'dup@example.com' }));

      await expect(service.updateEmail(1, 'dup@example.com')).rejects.toThrow(
        new ConflictException('User with email dup@example.com already exists'),
      );
      expect(user.email).toBe('student@example.com');
      expect(em.flush).not.toHaveBeenCalled();
    });

    it('turns a unique-email violation into Conflict, for two requests racing past the check', async () => {
      em.findOne.mockResolvedValueOnce(makeUser()).mockResolvedValueOnce(null);
      em.flush.mockRejectedValue(
        new UniqueConstraintViolationException(new Error('duplicate key')),
      );

      await expect(service.updateEmail(1, 'race@example.com')).rejects.toThrow(
        new ConflictException(
          'User with email race@example.com already exists',
        ),
      );
    });

    it('throws NotFound for an unknown user', async () => {
      em.findOne.mockResolvedValue(null);
      await expect(service.updateEmail(99, 'x@example.com')).rejects.toThrow(
        NotFoundException,
      );
      expect(em.flush).not.toHaveBeenCalled();
    });
  });

  describe('updatePassword', () => {
    const admin = {
      id: 100,
      email: 'admin@example.com',
      roles: [Role.PLATFORM_ADMIN],
    };

    it('stores the new hash and signs the user out of every session, in one transaction', async () => {
      const user = makeUser();
      em.findOne.mockResolvedValue(user);
      refreshTokensService.revokeAllForUser.mockImplementation(() => {
        // The revoke runs inside the transaction, after the hash is set
        expect(em.transactional).toHaveBeenCalledTimes(1);
        expect(user.hashedPassword).toBe('hashed-pw');
        return Promise.resolve();
      });

      await expect(
        service.updatePassword(1, 'newpass1', admin, 'admins-token'),
      ).resolves.toBe(user);
      expect(argon2.hash).toHaveBeenCalledWith('newpass1');
      // The admin's token is only kept when the password is their own
      expect(refreshTokensService.revokeAllForUser).toHaveBeenCalledWith(
        1,
        undefined,
      );
    });

    it('keeps the session an admin changes their own password from', async () => {
      em.findOne.mockResolvedValue(makeUser({ id: 100 }));

      await service.updatePassword(100, 'newpass1', admin, 'admins-token');
      expect(refreshTokensService.revokeAllForUser).toHaveBeenCalledWith(
        100,
        'admins-token',
      );
    });

    it('never stores the plain-text password', async () => {
      const user = makeUser();
      em.findOne.mockResolvedValue(user);

      await service.updatePassword(1, 'newpass1', admin);
      expect(JSON.stringify(user)).not.toContain('newpass1');
    });

    it('fails the whole change when revoking fails', async () => {
      em.findOne.mockResolvedValue(makeUser());
      refreshTokensService.revokeAllForUser.mockRejectedValue(
        new Error('db down'),
      );

      await expect(
        service.updatePassword(1, 'newpass1', admin),
      ).rejects.toThrow('db down');
    });

    it('throws NotFound for an unknown user, revoking nothing', async () => {
      em.findOne.mockResolvedValue(null);
      await expect(
        service.updatePassword(99, 'newpass1', admin),
      ).rejects.toThrow(NotFoundException);
      expect(refreshTokensService.revokeAllForUser).not.toHaveBeenCalled();
    });
  });

  describe('remove', () => {
    const admin = {
      id: 100,
      email: 'admin@example.com',
      roles: [Role.PLATFORM_ADMIN],
    };

    it('will not let an admin delete their own account', async () => {
      await expect(service.remove(100, admin)).rejects.toThrow(
        new ConflictException('You cannot delete your own account'),
      );
      expect(em.findOne).not.toHaveBeenCalled();
      expect(em.remove).not.toHaveBeenCalled();
    });

    it('removes and returns the user', async () => {
      const user = makeUser();
      em.findOne.mockResolvedValue(user);

      await expect(service.remove(1, admin)).resolves.toBe(user);
      expect(em.remove).toHaveBeenCalledWith(user);
      expect(em.flush).toHaveBeenCalledTimes(1);
    });

    it('throws NotFound for a missing user', async () => {
      em.findOne.mockResolvedValue(null);
      await expect(service.remove(99, admin)).rejects.toThrow(
        NotFoundException,
      );
      expect(em.remove).not.toHaveBeenCalled();
    });

    it('throws Conflict when the delete fails on flush', async () => {
      em.findOne.mockResolvedValue(makeUser());
      em.flush.mockRejectedValue(new Error('FK violation'));

      await expect(service.remove(1, admin)).rejects.toThrow(
        new ConflictException(
          'User with id 1 cannot be removed due to existing references',
        ),
      );
    });

    it('throws Conflict when remove itself throws', async () => {
      em.findOne.mockResolvedValue(makeUser());
      em.remove.mockImplementation(() => {
        throw new Error('boom');
      });

      await expect(service.remove(1, admin)).rejects.toThrow(ConflictException);
      expect(em.flush).not.toHaveBeenCalled();
    });
  });
});
