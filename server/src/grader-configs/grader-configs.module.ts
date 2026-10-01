import { Module } from '@nestjs/common';
import { GraderConfigsController } from './grader-configs.controller';
import { GraderConfigsService } from './grader-configs.service';

@Module({
  controllers: [GraderConfigsController],
  providers: [GraderConfigsService],
  exports: [GraderConfigsService],
})
export class GraderConfigsModule {}
