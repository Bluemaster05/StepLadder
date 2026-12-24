import { ConflictException, Injectable } from '@nestjs/common';
import {
  EntityManager,
  UniqueConstraintViolationException,
} from '@mikro-orm/postgresql';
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
    try {
      await this.em.flush();
    } catch (error) {
      if (error instanceof UniqueConstraintViolationException) {
        throw new ConflictException(
          `Solution for step id ${step.id} and user id ${user.id} already exists`,
        );
      }
      throw error;
    }
    return solution;
  }

  async findByStepIdAndUserId(stepId: number, userId: number) {
    const solution = await this.em.findOne(Solution, {
      step: { id: stepId },
      user: { id: userId },
    });
    return solution;
  }
}
