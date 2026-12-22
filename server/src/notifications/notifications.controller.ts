import { Body, Controller, Get, Patch } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/currentUser.decorator';
import { type JwtPayload } from '../common/types/JwtPayload.interface';
import { ErrorResponseDto } from '../common/dto/error-response.dto';
import { NotificationsService } from './notifications.service';
import {
  NotificationSettingsDto,
  UpdateNotificationPreferencesDto,
} from './dto/notification-preference.dto';

/** The signed-in user's notification email settings. */
@Controller('notifications')
@ApiCookieAuth('access_token')
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Get('preferences')
  @ApiOperation({
    summary:
      'The notification emails that apply to the current user, and which are on',
  })
  @ApiResponse({ status: 200, type: NotificationSettingsDto })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized',
    type: ErrorResponseDto,
  })
  async getPreferences(
    @CurrentUser() user: JwtPayload,
  ): Promise<NotificationSettingsDto> {
    return await this.notificationsService.getSettings(user.id);
  }

  @Patch('preferences')
  @ApiOperation({
    summary: 'Turn notification emails on or off for the current user',
  })
  @ApiResponse({ status: 200, type: NotificationSettingsDto })
  @ApiResponse({
    status: 400,
    description: "Bad Request. A notification that isn't for this account.",
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized',
    type: ErrorResponseDto,
  })
  async updatePreferences(
    @CurrentUser() user: JwtPayload,
    @Body() dto: UpdateNotificationPreferencesDto,
  ): Promise<NotificationSettingsDto> {
    return await this.notificationsService.updateSettings(user.id, dto);
  }
}
