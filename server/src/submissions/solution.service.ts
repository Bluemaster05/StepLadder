import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EntityManager } from '@mikro-orm/postgresql';
import { Solution } from './entities/solution.entity';
import { Step } from '../steps/entities/step.entity';
import { User } from '../users/entities/user.entity';

@Injectable()
export class SolutionService {
  constructor(private readonly em: EntityManager) {}

  async create(step: Step, user: User) {
    const existingSolution = await this.findByStepIdAndUserId(step.id, user.id);

    if (existingSolution) {
      throw new ConflictException(
        `Solution for step id ${step.id} and user id ${user.id} already exists`,
      );
    }

    const solution = this.em.create(Solution, {
      step,
      user,
      attempts: 0,
      isComplete: false,
    });

    this.em.persist(solution);
    await this.em.flush();
    return solution;
  }

  async findByStepIdAndUserId(stepId: number, userId: number) {
    const solution = await this.em.findOne(Solution, {
      step: { id: stepId },
      user: { id: userId },
    });
    return solution;
  }

  async findOne(stepId: number, userId: number) {
    const solution = await this.findByStepIdAndUserId(stepId, userId);

    if (!solution) {
      throw new NotFoundException(
        `Solution for step id ${stepId} and user id ${userId} not found`,
      );
    }

    return solution;
  }

  async getOrCreate(step: Step, user: User) {
    const existingSolution = await this.findByStepIdAndUserId(step.id, user.id);

    if (existingSolution) {
      return existingSolution;
    }

    return await this.create(step, user);
  }

  async incrementAttempts(solution: Solution) {
    solution.attempts = (solution.attempts ?? 0) + 1;
    await this.em.flush();
    return solution;
  }
}
