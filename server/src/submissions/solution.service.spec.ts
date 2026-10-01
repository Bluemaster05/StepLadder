import { ConflictException, NotFoundException } from '@nestjs/common';
import { describe, it, expect, beforeEach } from 'vitest';
import { SolutionService } from './solution.service';
import { Solution } from './entities/solution.entity';
import { Step } from '../steps/entities/step.entity';
import { User } from '../users/entities/user.entity';
import {
  asEntityManager,
  createMockEntityManager,
  type MockEntityManager,
} from '../test-utils/mock-entity-manager';

describe('SolutionService', () => {
  let em: MockEntityManager;
  let service: SolutionService;

  const step = Object.assign(new Step(), { id: 3 });
  const user = Object.assign(new User(), { id: 7 });
  const existing = () =>
    Object.assign(new Solution(), { id: 11, attempts: 2, isComplete: false });

  beforeEach(() => {
    em = createMockEntityManager();
    service = new SolutionService(asEntityManager(em));
  });

  it('looks a solution up by step and user', async () => {
    await service.findByStepIdAndUserId(3, 7);
    expect(em.findOne).toHaveBeenCalledWith(Solution, {
      step: { id: 3 },
      user: { id: 7 },
    });
  });

  describe('create', () => {
    it('starts a new solution with no attempts', async () => {
      const solution = await service.create(step, user);

      expect(em.create).toHaveBeenCalledWith(Solution, {
        step,
        user,
        attempts: 0,
        isComplete: false,
      });
      expect(em.persist).toHaveBeenCalledWith(solution);
      expect(em.flush).toHaveBeenCalled();
    });

    it('refuses a second solution for the same step and user', async () => {
      em.findOne.mockResolvedValue(existing());
      await expect(service.create(step, user)).rejects.toThrow(
        ConflictException,
      );
      expect(em.persist).not.toHaveBeenCalled();
    });
  });

  describe('findOne', () => {
    it('returns the solution', async () => {
      const solution = existing();
      em.findOne.mockResolvedValue(solution);
      await expect(service.findOne(3, 7)).resolves.toBe(solution);
    });

    it('throws NotFound when there is none', async () => {
      await expect(service.findOne(3, 7)).rejects.toThrow(
        new NotFoundException('Solution for step id 3 and user id 7 not found'),
      );
    });
  });

  describe('getOrCreate', () => {
    it('returns the existing solution without creating one', async () => {
      const solution = existing();
      em.findOne.mockResolvedValue(solution);

      await expect(service.getOrCreate(step, user)).resolves.toBe(solution);
      expect(em.create).not.toHaveBeenCalled();
    });

    it('creates one when there is none', async () => {
      await service.getOrCreate(step, user);
      expect(em.create).toHaveBeenCalledWith(
        Solution,
        expect.objectContaining({ step, user }),
      );
    });
  });

  it('counts another attempt', async () => {
    const solution = existing();
    await service.incrementAttempts(solution);
    expect(solution.attempts).toBe(3);
    expect(em.flush).toHaveBeenCalled();
  });
});
