import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Roles } from '../auth/roles.decorator';
import { CurrentUser } from '../common/decorators/currentUser.decorator';
import { ErrorResponseDto } from '../common/dto/error-response.dto';
import { type JwtPayload } from '../common/types/JwtPayload.interface';
import { Role } from '../users/enums/role.enum';
import {
  TeacherDashboardDto,
  TeacherDashboardQueryDto,
  TeacherPeopleDto,
} from './dto/teacher-overview.dto';
import { TeacherOverviewService } from './teacher-overview.service';

@ApiTags('teacher-overview')
@Controller('teacher-overview')
@Roles(Role.TEACHER)
export class TeacherOverviewController {
  constructor(private readonly overview: TeacherOverviewService) {}

  @Get('dashboard')
  @ApiOperation({
    summary: "The teacher dashboard's numbers, over their current courses",
  })
  @ApiResponse({ status: 200, type: TeacherDashboardDto })
  @ApiResponse({ status: 400, type: ErrorResponseDto })
  @ApiResponse({ status: 403, type: ErrorResponseDto })
  dashboard(
    @CurrentUser() user: JwtPayload,
    @Query() query: TeacherDashboardQueryDto,
  ): Promise<TeacherDashboardDto> {
    return this.overview.dashboard(user, query.today);
  }

  @Get('people')
  @ApiOperation({ summary: "Everyone in the teacher's current courses" })
  @ApiResponse({ status: 200, type: TeacherPeopleDto })
  @ApiResponse({ status: 403, type: ErrorResponseDto })
  people(@CurrentUser() user: JwtPayload): Promise<TeacherPeopleDto> {
    return this.overview.people(user);
  }
}
