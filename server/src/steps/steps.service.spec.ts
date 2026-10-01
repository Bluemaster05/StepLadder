import { Test, TestingModule } from '@nestjs/testing';
import { StepsService } from './steps.service';

describe('StepsService', () => {
  let service: StepsService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [StepsService],
    })
      // Mock the database and any services the test doesn't provide
      .useMocker(() => ({}))
      .compile();

    service = module.get<StepsService>(StepsService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
