import { Test, TestingModule } from '@nestjs/testing';
import { GradingTypeService } from './grading-type.service';

describe('GradingTypeService', () => {
  let service: GradingTypeService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [GradingTypeService],
    }).compile();

    service = module.get<GradingTypeService>(GradingTypeService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
