import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/currentUser.decorator';
import { type JwtPayload } from '../common/types/JwtPayload.interface';
import { ErrorResponseDto } from '../common/dto/error-response.dto';
import { InAppNotificationsService } from './in-app-notifications.service';
import { NotificationsService } from './notifications.service';
import {
  NotificationSettingsDto,
  UpdateNotificationPreferencesDto,
} from './dto/notification-preference.dto';
import {
  NotificationListDto,
  NotificationListQueryDto,
  UnreadNotificationCountDto,
} from './dto/notification.dto';

/** The signed-in user's notifications, and their settings for them. */
@Controller('notifications')
@ApiCookieAuth('access_token')
@ApiResponse({
  status: 401,
  description: 'Unauthorized',
  type: ErrorResponseDto,
})
export class NotificationsController {
  constructor(
    private readonly notificationsService: NotificationsService,
    private readonly inApp: InAppNotificationsService,
  ) {}

  @Get()
  @ApiOperation({ summary: "The current user's notifications, newest first" })
  @ApiResponse({ status: 200, type: NotificationListDto })
  async list(
    @CurrentUser() user: JwtPayload,
    @Query() query: NotificationListQueryDto,
  ): Promise<NotificationListDto> {
    return await this.inApp.list(user.id, query);
  }

  @Get('unread-count')
  @ApiOperation({ summary: 'How many notifications the user has not read' })
  @ApiResponse({ status: 200, type: UnreadNotificationCountDto })
  async unreadCount(
    @CurrentUser() user: JwtPayload,
  ): Promise<UnreadNotificationCountDto> {
    return { count: await this.inApp.unreadCount(user.id) };
  }

  @Post('read-all')
  @HttpCode(204)
  @ApiOperation({ summary: "Mark all of the user's notifications as read" })
  @ApiResponse({ status: 204 })
  async markAllRead(@CurrentUser() user: JwtPayload): Promise<void> {
    await this.inApp.markAllRead(user.id);
  }

  @Post(':id/read')
  @HttpCode(204)
  @ApiOperation({ summary: "Mark one of the user's notifications as read" })
  @ApiResponse({ status: 204 })
  @ApiResponse({
    status: 404,
    description: 'Not Found',
    type: ErrorResponseDto,
  })
  async markRead(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<void> {
    await this.inApp.markRead(user.id, id);
  }

  @Get('preferences')
  @ApiOperation({
    summary:
      'The notifications that apply to the current user, and which are on',
  })
  @ApiResponse({ status: 200, type: NotificationSettingsDto })
  async getPreferences(
    @CurrentUser() user: JwtPayload,
  ): Promise<NotificationSettingsDto> {
    return await this.notificationsService.getSettings(user.id);
  }

  @Patch('preferences')
  @ApiOperation({
    summary: 'Turn notifications on or off for the current user',
  })
  @ApiResponse({ status: 200, type: NotificationSettingsDto })
  @ApiResponse({
    status: 400,
    description:
      "Bad Request. A notification that isn't for this account, or is never emailed.",
    type: ErrorResponseDto,
  })
  async updatePreferences(
    @CurrentUser() user: JwtPayload,
    @Body() dto: UpdateNotificationPreferencesDto,
  ): Promise<NotificationSettingsDto> {
    return await this.notificationsService.updateSettings(user.id, dto);
  }
}
