import { Body, Controller, Get, HttpCode, Post, Put } from '@nestjs/common';
import { ApiOperation, ApiResponse } from '@nestjs/swagger';
import { Roles } from '../auth/roles.decorator';
import { Role } from '../users/enums/role.enum';
import { ErrorResponseDto } from '../common/dto/error-response.dto';
import { CurrentUser } from '../common/decorators/currentUser.decorator';
import { type JwtPayload } from '../common/types/JwtPayload.interface';
import { MailSettingsService } from './mail-settings.service';
import {
  EmailTemplatePreviewDto,
  MailSettingsDto,
  SendTestEmailDto,
  SendTestEmailResponseDto,
  UpdateMailSettingsDto,
} from './dto/mail-settings.dto';

/** The admin Email page: mail server settings, a test send, and every email's preview. */
@Controller('admin/email')
@Roles(Role.PLATFORM_ADMIN)
export class AdminEmailController {
  constructor(private readonly mailSettings: MailSettingsService) {}

  @Get('settings')
  @ApiOperation({
    summary:
      'The mail server settings, without the password (platform admins only)',
  })
  @ApiResponse({ status: 200, type: MailSettingsDto })
  @ApiResponse({ status: 403, type: ErrorResponseDto })
  getSettings(): Promise<MailSettingsDto> {
    return this.mailSettings.get();
  }

  @Put('settings')
  @ApiOperation({
    summary: 'Save the mail server settings (platform admins only)',
    description:
      'Takes effect with the next email; no restart needed. Leave password out to keep the saved one.',
  })
  @ApiResponse({ status: 200, type: MailSettingsDto })
  @ApiResponse({
    status: 400,
    description:
      'Bad Request. An unknown time zone, or a From without an address.',
    type: ErrorResponseDto,
  })
  @ApiResponse({ status: 403, type: ErrorResponseDto })
  updateSettings(@Body() dto: UpdateMailSettingsDto): Promise<MailSettingsDto> {
    return this.mailSettings.update(dto);
  }

  @Post('test')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Send a test email with the saved settings, right away (platform admins only)',
  })
  @ApiResponse({ status: 200, type: SendTestEmailResponseDto })
  @ApiResponse({
    status: 400,
    description: "Bad Request. No mail server saved, or the server's error.",
    type: ErrorResponseDto,
  })
  @ApiResponse({ status: 403, type: ErrorResponseDto })
  async sendTest(
    @Body() dto: SendTestEmailDto,
    @CurrentUser() user: JwtPayload,
  ): Promise<SendTestEmailResponseDto> {
    return { message: await this.mailSettings.sendTest(dto.to.trim(), user) };
  }

  @Get('templates')
  @ApiOperation({
    summary:
      'Every email the app sends, with who gets it and a preview with sample data (platform admins only)',
  })
  @ApiResponse({ status: 200, type: [EmailTemplatePreviewDto] })
  @ApiResponse({ status: 403, type: ErrorResponseDto })
  templates(): Promise<EmailTemplatePreviewDto[]> {
    return this.mailSettings.previews();
  }
}
