import { Controller, Get, Param, ParseIntPipe } from '@nestjs/common';
import { ApiOperation, ApiResponse } from '@nestjs/swagger';
import { CourseRoles } from '../auth/course-roles.decorator';
import { ErrorResponseDto } from '../common/dto/error-response.dto';
import { CourseMembershipRole } from '../courses/enums/course-membership-role.enum';
import { LiveGradingDto } from './dto/live-grading.dto';
import { LiveGradingService } from './live-grading.service';

@Controller('assignments/:id/live-grading')
export class LiveGradingController {
  constructor(private readonly liveGrading: LiveGradingService) {}

  @Get()
  @CourseRoles(CourseMembershipRole.TEACHING_ASSISTANT)
  @ApiOperation({
    summary: "What is happening to students' submissions right now",
    description:
      'Meant for polling. Submissions scheduled, queued or running, ones finished in the last 5 minutes, and students waiting on a resubmission cooldown.',
  })
  @ApiResponse({ status: 200, type: LiveGradingDto })
  @ApiResponse({ status: 403, type: ErrorResponseDto })
  @ApiResponse({ status: 404, type: ErrorResponseDto })
  forAssignment(
    @Param('id', ParseIntPipe) id: number,
  ): Promise<LiveGradingDto> {
    return this.liveGrading.forAssignment(id);
  }
}
