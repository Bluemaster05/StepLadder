import { Module } from '@nestjs/common';
import { CoursesService } from './courses.service';
import { CoursesController } from './courses.controller';
import { UsersModule } from '../users/users.module';
import { AccountEmailsModule } from '../auth/account-emails.module';
import { NotificationsModule } from '../notifications/notifications.module';

@Module({
  controllers: [CoursesController],
  providers: [CoursesService],
  exports: [CoursesService],
  imports: [UsersModule, AccountEmailsModule, NotificationsModule],
})
export class CoursesModule {}
