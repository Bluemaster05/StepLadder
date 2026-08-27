import { Test, TestingModule } from '@nestjs/testing';
import { GradingTypeController } from './grading-type.controller';
import { GradingTypeService } from './grading-type.service';

describe('GradingTypeController', () => {
  let controller: GradingTypeController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [GradingTypeController],
      providers: [GradingTypeService],
    }).compile();

    controller = module.get<GradingTypeController>(GradingTypeController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
