import { NotFoundException } from '@nestjs/common';
import { describe, it, expect, beforeEach } from 'vitest';
import { GradingTypeService } from './grading-type.service';
import { GradingType } from './entities/grading-type.entity';
import { GradingTypeEnum } from './enums/gradingType.enum';
import {
  asEntityManager,
  createMockEntityManager,
} from '../test-utils/mock-entity-manager';

describe('GradingTypeService', () => {
  let em: ReturnType<typeof createMockEntityManager>;
  let service: GradingTypeService;

  const make = (id: number, type: GradingTypeEnum): GradingType =>
    Object.assign(new GradingType(), { id, type });

  beforeEach(() => {
    em = createMockEntityManager();
    service = new GradingTypeService(asEntityManager(em));
  });

  it('findAll returns every grading type', async () => {
    const all = [
      make(1, GradingTypeEnum.CHECKOFF),
      make(2, GradingTypeEnum.AUTOGRADE),
    ];
    em.findAll.mockResolvedValue(all);
    await expect(service.findAll()).resolves.toBe(all);
    expect(em.findAll).toHaveBeenCalledWith(GradingType);
  });

  it('findOne returns the grading type by id', async () => {
    const one = make(2, GradingTypeEnum.AUTOGRADE);
    em.findOne.mockResolvedValue(one);
    await expect(service.findOne(2)).resolves.toBe(one);
    expect(em.findOne).toHaveBeenCalledWith(GradingType, { id: 2 });
  });

  it('findOne 404s an unknown id', async () => {
    await expect(service.findOne(99)).rejects.toThrow(
      new NotFoundException('GradingType with id 99 not found'),
    );
  });
});
