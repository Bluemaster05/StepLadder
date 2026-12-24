import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiResponse } from '@nestjs/swagger';
import { Roles } from '../auth/roles.decorator';
import { Role } from '../users/enums/role.enum';
import { ErrorResponseDto } from '../common/dto/error-response.dto';
import {
  UserFeedbackListResponseDto,
  UserFeedbackQueryDto,
} from './dto/user-feedback.dto';
import { UserFeedbackGuard } from './userFeedback.guard';
import { UserFeedbackService } from './user-feedback.service';

@Controller('admin/user-feedback')
@Roles(Role.PLATFORM_ADMIN)
@UseGuards(UserFeedbackGuard)
export class AdminUserFeedbackController {
  constructor(private readonly userFeedback: UserFeedbackService) {}

  @Get()
  @ApiOperation({
    summary: 'The feedback users sent, newest first (platform admins only)',
  })
  @ApiResponse({ status: 200, type: UserFeedbackListResponseDto })
  @ApiResponse({ status: 403, type: ErrorResponseDto })
  @ApiResponse({
    status: 404,
    description: 'Feedback is not turned on for this server.',
    type: ErrorResponseDto,
  })
  list(
    @Query() query: UserFeedbackQueryDto,
  ): Promise<UserFeedbackListResponseDto> {
    return this.userFeedback.list(query);
  }
}
