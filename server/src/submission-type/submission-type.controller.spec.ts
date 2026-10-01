import { vi, describe, it, expect } from 'vitest';
import { SubmissionTypeController } from './submission-type.controller';
import { SubmissionTypeService } from './submission-type.service';
import { SubmissionType } from './entities/submission-type.entity';
import { stub } from '../test-utils/stub';

describe('SubmissionTypeController', () => {
  const result = [Object.assign(new SubmissionType(), { id: 1 })];
  const findAll = vi.fn().mockResolvedValue(result);
  const findOne = vi.fn().mockResolvedValue(result[0]);
  const controller = new SubmissionTypeController(
    stub<SubmissionTypeService>({ findAll, findOne }),
  );

  it('findAll delegates to the service', async () => {
    await expect(controller.findAll()).resolves.toBe(result);
    expect(findAll).toHaveBeenCalledWith();
  });

  it('findOne passes the id through', async () => {
    await expect(controller.findOne(1)).resolves.toBe(result[0]);
    expect(findOne).toHaveBeenCalledWith(1);
  });
});
