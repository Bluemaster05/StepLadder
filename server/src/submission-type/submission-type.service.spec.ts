import { Test, TestingModule } from '@nestjs/testing';
import { SubmissionTypeService } from './submission-type.service';

describe('SubmissionTypeService', () => {
  let service: SubmissionTypeService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [SubmissionTypeService],
    })
      // Mock the database and any services the test doesn't provide
      .useMocker(() => ({}))
      .compile();

    service = module.get<SubmissionTypeService>(SubmissionTypeService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
