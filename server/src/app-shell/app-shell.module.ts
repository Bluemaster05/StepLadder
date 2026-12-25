import { Module } from '@nestjs/common';
import { CoursesModule } from '../courses/courses.module';
import { UsersModule } from '../users/users.module';
import { AppShellController } from './app-shell.controller';

@Module({
  imports: [UsersModule, CoursesModule],
  controllers: [AppShellController],
})
export class AppShellModule {}
