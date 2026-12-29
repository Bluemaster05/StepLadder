import { NotificationsModule } from '../notifications/notifications.module';
import { Module } from '@nestjs/common';
import { AssignmentsService } from './assignments.service';
import { AssignmentsController } from './assignments.controller';
import { CoursesModule } from '../courses/courses.module';
import { AssignmentAttachmentsController } from './attachments/assignment-attachments.controller';
import { AssignmentAttachmentsService } from './attachments/assignment-attachments.service';

@Module({
  imports: [CoursesModule, NotificationsModule],
  controllers: [AssignmentsController, AssignmentAttachmentsController],
  providers: [AssignmentsService, AssignmentAttachmentsService],
  exports: [AssignmentsService],
})
export class AssignmentsModule {}
