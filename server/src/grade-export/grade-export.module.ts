import { Module } from '@nestjs/common';
import { CoursesModule } from '../courses/courses.module';
import { GradeExportController } from './grade-export.controller';
import { GradeExportService } from './grade-export.service';

@Module({
  imports: [CoursesModule],
  controllers: [GradeExportController],
  providers: [GradeExportService],
})
export class GradeExportModule {}
