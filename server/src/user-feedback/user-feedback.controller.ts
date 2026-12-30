import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/currentUser.decorator';
import { type JwtPayload } from '../common/types/JwtPayload.interface';
import { ErrorResponseDto } from '../common/dto/error-response.dto';
import {
  CreateUserFeedbackDto,
  UserFeedbackStatusDto,
} from './dto/user-feedback.dto';
import {
  RateLimiter,
  TooManyRequestsException,
} from '../common/rateLimit/rateLimiter';
import { UserFeedbackGuard } from './userFeedback.guard';
import { UserFeedbackService } from './user-feedback.service';
import { userFeedbackEnabled } from './userFeedbackEnabled';

/** Feedback about StepLadder, from any signed-in user. */
@Controller('user-feedback')
@ApiCookieAuth('access_token')
export class UserFeedbackController {
  private readonly limiter = new RateLimiter(20, 24 * 60 * 60 * 1000);

  constructor(private readonly userFeedback: UserFeedbackService) {}

  @Get('status')
  @ApiOperation({
    summary:
      'Whether this server collects feedback, so the app can show the form',
  })
  @ApiResponse({ status: 200, type: UserFeedbackStatusDto })
  @ApiResponse({ status: 401, type: ErrorResponseDto })
  status(): UserFeedbackStatusDto {
    return { enabled: userFeedbackEnabled() };
  }

  @Post()
  @HttpCode(204)
  @UseGuards(UserFeedbackGuard)
  @ApiOperation({ summary: 'Send feedback about StepLadder' })
  @ApiResponse({ status: 204, description: 'Saved' })
  @ApiResponse({ status: 400, type: ErrorResponseDto })
  @ApiResponse({ status: 401, type: ErrorResponseDto })
  @ApiResponse({
    status: 404,
    description: 'Feedback is not turned on for this server.',
    type: ErrorResponseDto,
  })
  async create(
    @CurrentUser() user: JwtPayload,
    @Body() dto: CreateUserFeedbackDto,
  ): Promise<void> {
    if (!this.limiter.allow(String(user.id))) {
      throw new TooManyRequestsException(
        'Daily feedback limit reached. Try again tomorrow.',
      );
    }
    await this.userFeedback.create(user.id, dto);
  }
}
