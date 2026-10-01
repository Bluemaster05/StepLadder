import { Test, TestingModule } from '@nestjs/testing';
import { GradingTypeController } from './grading-type.controller';
import { GradingTypeService } from './grading-type.service';

describe('GradingTypeController', () => {
  let controller: GradingTypeController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [GradingTypeController],
      providers: [GradingTypeService],
    })
      // Mock the database and any services the test doesn't provide
      .useMocker(() => ({}))
      .compile();

    controller = module.get<GradingTypeController>(GradingTypeController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
