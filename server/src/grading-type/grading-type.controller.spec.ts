import { vi, describe, it, expect } from 'vitest';
import { GradingTypeController } from './grading-type.controller';
import { GradingTypeService } from './grading-type.service';
import { GradingType } from './entities/grading-type.entity';
import { stub } from '../test-utils/stub';

describe('GradingTypeController', () => {
  const result = [Object.assign(new GradingType(), { id: 1 })];
  const findAll = vi.fn().mockResolvedValue(result);
  const findOne = vi.fn().mockResolvedValue(result[0]);
  const controller = new GradingTypeController(
    stub<GradingTypeService>({ findAll, findOne }),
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
