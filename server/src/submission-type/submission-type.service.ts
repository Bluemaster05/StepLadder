import { Injectable, NotFoundException } from '@nestjs/common';
import { EntityManager } from '@mikro-orm/postgresql';
import { SubmissionType } from './entities/submission-type.entity';

@Injectable()
export class SubmissionTypeService {
  constructor(private readonly em: EntityManager) {}

  async findAll() {
    return await this.em.findAll(SubmissionType);
  }

  async findOne(id: number) {
    const submissionType = await this.em.findOne(SubmissionType, { id });
    if (!submissionType) {
      throw new NotFoundException(`SubmissionType with id ${id} not found`);
    }
    return submissionType;
  }
}
