import { Module } from '@nestjs/common';
import { GradingTypeService } from './grading-type.service';
import { GradingTypeController } from './grading-type.controller';

@Module({
  controllers: [GradingTypeController],
  providers: [GradingTypeService],
  exports: [GradingTypeService],
})
export class GradingTypeModule {}
