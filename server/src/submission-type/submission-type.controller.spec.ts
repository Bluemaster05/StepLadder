import { Test, TestingModule } from '@nestjs/testing';
import { SubmissionTypeController } from './submission-type.controller';
import { SubmissionTypeService } from './submission-type.service';

describe('SubmissionTypeController', () => {
  let controller: SubmissionTypeController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [SubmissionTypeController],
      providers: [SubmissionTypeService],
    })
      // Mock the database and any services the test doesn't provide
      .useMocker(() => ({}))
      .compile();

    controller = module.get<SubmissionTypeController>(SubmissionTypeController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
