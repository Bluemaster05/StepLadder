import { Injectable, NotFoundException } from '@nestjs/common';
import { EntityManager } from '@mikro-orm/postgresql';
import { GradingType } from './entities/grading-type.entity';

@Injectable()
export class GradingTypeService {
  constructor(private readonly em: EntityManager) {}

  async findAll() {
    return await this.em.findAll(GradingType);
  }

  async findOne(id: number) {
    const gradingType = await this.em.findOne(GradingType, { id });
    if (!gradingType) {
      throw new NotFoundException(`GradingType with id ${id} not found`);
    }
    return gradingType;
  }
}
