import { NotFoundException } from '@nestjs/common';
import { describe, it, expect, beforeEach } from 'vitest';
import { SubmissionTypeService } from './submission-type.service';
import { SubmissionType } from './entities/submission-type.entity';
import { SubmissionTypeEnum } from './enums/SubmissionType.enum';
import {
  asEntityManager,
  createMockEntityManager,
} from '../test-utils/mock-entity-manager';

describe('SubmissionTypeService', () => {
  let em: ReturnType<typeof createMockEntityManager>;
  let service: SubmissionTypeService;

  const make = (id: number, type: SubmissionTypeEnum): SubmissionType =>
    Object.assign(new SubmissionType(), { id, type });

  beforeEach(() => {
    em = createMockEntityManager();
    service = new SubmissionTypeService(asEntityManager(em));
  });

  it('findAll returns every submission type', async () => {
    const all = [
      make(1, SubmissionTypeEnum.PlainText),
      make(2, SubmissionTypeEnum.FileUpload),
    ];
    em.findAll.mockResolvedValue(all);
    await expect(service.findAll()).resolves.toBe(all);
    expect(em.findAll).toHaveBeenCalledWith(SubmissionType);
  });

  it('findOne returns the submission type by id', async () => {
    const one = make(2, SubmissionTypeEnum.FileUpload);
    em.findOne.mockResolvedValue(one);
    await expect(service.findOne(2)).resolves.toBe(one);
    expect(em.findOne).toHaveBeenCalledWith(SubmissionType, { id: 2 });
  });

  it('findOne 404s an unknown id', async () => {
    await expect(service.findOne(99)).rejects.toThrow(
      new NotFoundException('SubmissionType with id 99 not found'),
    );
  });
});
