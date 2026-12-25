import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/currentUser.decorator';
import { ErrorResponseDto } from '../common/dto/error-response.dto';
import { type JwtPayload } from '../common/types/JwtPayload.interface';
import { CoursesService } from '../courses/courses.service';
import { UsersService } from '../users/users.service';
import { userFeedbackEnabled } from '../user-feedback/userFeedbackEnabled';
import { AppShellDto } from './dto/app-shell.dto';

/**
 * What the sidebar around every signed-in page needs, in one request. Browsers only send six
 * at a time to a server without HTTP/2, so several here would make the page's own data wait.
 */
@ApiTags('app-shell')
@Controller('app-shell')
export class AppShellController {
  constructor(
    private readonly users: UsersService,
    private readonly courses: CoursesService,
  ) {}

  @Get()
  @ApiOperation({
    summary: "The signed-in user's profile, courses and what to link to",
  })
  @ApiResponse({ status: 200, type: AppShellDto })
  @ApiResponse({ status: 401, type: ErrorResponseDto })
  @ApiResponse({
    status: 404,
    description: 'The account was deleted',
    type: ErrorResponseDto,
  })
  async get(@CurrentUser() user: JwtPayload): Promise<AppShellDto> {
    const [profile, courses, archivedCourseCount] = await Promise.all([
      this.users.findOne(user.id),
      this.courses.findAll(user),
      this.courses.countArchived(user),
    ]);
    return {
      user: profile,
      courses,
      archivedCourseCount,
      feedbackEnabled: userFeedbackEnabled(),
    };
  }
}
