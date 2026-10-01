import { Test, TestingModule } from '@nestjs/testing';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { EntityManager, wrap } from '@mikro-orm/postgresql';
import * as argon2 from 'argon2';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import { UsersService } from './users.service';
import { User } from './entities/user.entity';
import { Role } from './enums/role.enum';
import {
  asEntityManager,
  createMockEntityManager,
  type MockEntityManager,
} from '../test-utils/mock-entity-manager';

vi.mock('argon2', () => ({
  hash: vi.fn(),
  verify: vi.fn(),
}));

const assign = vi.fn();
vi.mock('@mikro-orm/postgresql', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@mikro-orm/postgresql')>();
  return {
    ...actual,
    wrap: vi.fn(() => ({ assign })),
  };
});

describe('UsersService', () => {
  let service: UsersService;
  let em: MockEntityManager;

  const makeUser = (overrides: Partial<User> = {}): User =>
    Object.assign(new User(), {
      id: 1,
      email: 'student@example.com',
      role: Role.STUDENT,
      hashedPassword: 'old-hash',
      ...overrides,
    });

  beforeEach(async () => {
    vi.clearAllMocks();
    vi.mocked(argon2.hash).mockResolvedValue('hashed-pw');
    em = createMockEntityManager();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        { provide: EntityManager, useValue: asEntityManager(em) },
      ],
    }).compile();

    service = module.get<UsersService>(UsersService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('create', () => {
    it('hashes the password, persists and returns the new user', async () => {
      em.findOne.mockResolvedValue(null);

      const result = await service.create(
        'new@example.com',
        'secret123',
        Role.STUDENT,
      );

      expect(argon2.hash).toHaveBeenCalledWith('secret123');
      expect(em.findOne).toHaveBeenCalledWith(User, {
        email: 'new@example.com',
      });
      expect(em.create).toHaveBeenCalledWith(User, {
        email: 'new@example.com',
        role: Role.STUDENT,
        hashedPassword: 'hashed-pw',
      });
      expect(em.persist).toHaveBeenCalledWith(result);
      expect(em.flush).toHaveBeenCalledTimes(1);
      expect(result).toEqual({
        email: 'new@example.com',
        role: Role.STUDENT,
        hashedPassword: 'hashed-pw',
      });
    });

    it('never stores the plain-text password', async () => {
      await service.create('new@example.com', 'secret123', Role.STUDENT);
      expect(JSON.stringify(em.create.mock.calls)).not.toContain('secret123');
    });

    it('throws Conflict for a duplicate email and does not persist', async () => {
      em.findOne.mockResolvedValue(makeUser({ email: 'dup@example.com' }));

      await expect(
        service.create('dup@example.com', 'secret123', Role.STUDENT),
      ).rejects.toThrow(
        new ConflictException('User with email dup@example.com already exists'),
      );
      expect(em.create).not.toHaveBeenCalled();
      expect(em.persist).not.toHaveBeenCalled();
      expect(em.flush).not.toHaveBeenCalled();
    });

    it('propagates flush errors', async () => {
      em.flush.mockRejectedValue(new Error('db down'));
      await expect(
        service.create('new@example.com', 'secret123', Role.STUDENT),
      ).rejects.toThrow('db down');
    });
  });

  describe('createTeacher', () => {
    it('creates a user with the TEACHER role', async () => {
      const result = await service.createTeacher({
        email: 't@example.com',
        password: 'secret123',
      });

      expect(em.create).toHaveBeenCalledWith(User, {
        email: 't@example.com',
        role: Role.TEACHER,
        hashedPassword: 'hashed-pw',
      });
      expect(result).toMatchObject({ role: Role.TEACHER });
    });

    it('throws Conflict when the teacher email is taken', async () => {
      em.findOne.mockResolvedValue(makeUser());
      await expect(
        service.createTeacher({ email: 'student@example.com', password: 'x' }),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('findAll', () => {
    it('returns every user', async () => {
      const users = [makeUser(), makeUser({ id: 2 })];
      em.findAll.mockResolvedValue(users);

      await expect(service.findAll()).resolves.toBe(users);
      expect(em.findAll).toHaveBeenCalledWith(User);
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
  });

  describe('update', () => {
    it('re-hashes a new password and assigns the other fields', async () => {
      const user = makeUser();
      em.findOne.mockResolvedValue(user);

      const result = await service.update(1, {
        password: 'new-secret',
        email: 'changed@example.com',
      });

      expect(argon2.hash).toHaveBeenCalledWith('new-secret');
      expect(result.hashedPassword).toBe('hashed-pw');
      expect(wrap).toHaveBeenCalledWith(user);
      expect(assign).toHaveBeenCalledWith({ email: 'changed@example.com' });
      expect(em.flush).toHaveBeenCalledTimes(1);
      expect(result).toBe(user);
    });

    it('leaves the password alone when none is given', async () => {
      const user = makeUser();
      em.findOne.mockResolvedValue(user);

      await service.update(1, { role: Role.TEACHER });

      expect(argon2.hash).not.toHaveBeenCalled();
      expect(user.hashedPassword).toBe('old-hash');
      expect(assign).toHaveBeenCalledWith({ role: Role.TEACHER });
    });

    it('ignores an empty-string password', async () => {
      const user = makeUser();
      em.findOne.mockResolvedValue(user);

      await service.update(1, { password: '' });

      expect(argon2.hash).not.toHaveBeenCalled();
      expect(user.hashedPassword).toBe('old-hash');
      expect(assign).toHaveBeenCalledWith({});
    });

    it('throws NotFound for a missing user without flushing', async () => {
      em.findOne.mockResolvedValue(null);
      await expect(service.update(99, { email: 'x@y.com' })).rejects.toThrow(
        NotFoundException,
      );
      expect(em.flush).not.toHaveBeenCalled();
    });

    it.todo(
      'BUG: update() does not check that a new email is unused, and User.email has no unique constraint, so two accounts can end up sharing an email (create() only guards with a non-atomic findOne).',
    );
  });

  describe('remove', () => {
    it('removes and returns the user', async () => {
      const user = makeUser();
      em.findOne.mockResolvedValue(user);

      await expect(service.remove(1)).resolves.toBe(user);
      expect(em.remove).toHaveBeenCalledWith(user);
      expect(em.flush).toHaveBeenCalledTimes(1);
    });

    it('throws NotFound for a missing user', async () => {
      em.findOne.mockResolvedValue(null);
      await expect(service.remove(99)).rejects.toThrow(NotFoundException);
      expect(em.remove).not.toHaveBeenCalled();
    });

    it('throws Conflict when the delete fails on flush', async () => {
      em.findOne.mockResolvedValue(makeUser());
      em.flush.mockRejectedValue(new Error('FK violation'));

      await expect(service.remove(1)).rejects.toThrow(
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

      await expect(service.remove(1)).rejects.toThrow(ConflictException);
      expect(em.flush).not.toHaveBeenCalled();
    });
  });
});
