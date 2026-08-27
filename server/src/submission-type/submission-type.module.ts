import { Module } from '@nestjs/common';
import { SubmissionTypeService } from './submission-type.service';
import { SubmissionTypeController } from './submission-type.controller';

@Module({
  controllers: [SubmissionTypeController],
  providers: [SubmissionTypeService],
  exports: [SubmissionTypeService],
})
export class SubmissionTypeModule {}
