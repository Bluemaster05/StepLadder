import {
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiParam, ApiResponse } from '@nestjs/swagger';
import { PlatformViewers, Roles } from '../auth/roles.decorator';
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
  @PlatformViewers()
  @ApiOperation({
    summary:
      'The feedback users sent, newest first (platform admins and viewers)',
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

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Permanently delete one piece of feedback (platform admins only)',
  })
  @ApiParam({ name: 'id', type: Number })
  @ApiResponse({ status: 204 })
  @ApiResponse({ status: 403, type: ErrorResponseDto })
  @ApiResponse({
    status: 404,
    description:
      'It was already deleted, or feedback is not turned on for this server.',
    type: ErrorResponseDto,
  })
  remove(@Param('id', ParseIntPipe) id: number): Promise<void> {
    return this.userFeedback.remove(id);
  }
}
