import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
} from '@nestjs/common';
import { ApiOperation, ApiResponse } from '@nestjs/swagger';
import { Roles } from '../auth/roles.decorator';
import { ErrorResponseDto } from '../common/dto/error-response.dto';
import { Role } from '../users/enums/role.enum';
import {
  AddSignUpDomainDto,
  SignUpDomainDto,
  SignUpSettingsDto,
} from './dto/sign-up-domain.dto';
import { SignUpDomainsService } from './sign-up-domains.service';

/** The admin Sign-up page: which email domains can make an account. */
@Controller('admin/sign-up')
@Roles(Role.PLATFORM_ADMIN)
export class SignUpDomainsController {
  constructor(private readonly domains: SignUpDomainsService) {}

  @Get()
  @ApiOperation({ summary: 'The allowed email domains (platform admins only)' })
  @ApiResponse({ status: 200, type: SignUpSettingsDto })
  @ApiResponse({ status: 403, type: ErrorResponseDto })
  settings(): Promise<SignUpSettingsDto> {
    return this.domains.settings();
  }

  @Post('domains')
  @ApiOperation({ summary: 'Allow an email domain (platform admins only)' })
  @ApiResponse({ status: 201, type: SignUpDomainDto })
  @ApiResponse({ status: 400, type: ErrorResponseDto })
  @ApiResponse({ status: 403, type: ErrorResponseDto })
  @ApiResponse({ status: 409, type: ErrorResponseDto })
  add(@Body() dto: AddSignUpDomainDto): Promise<SignUpDomainDto> {
    return this.domains.add(dto.domain);
  }

  @Delete('domains/:id')
  @HttpCode(204)
  @ApiOperation({
    summary:
      'Stop allowing an email domain; existing accounts stay (platform admins only)',
  })
  @ApiResponse({ status: 204 })
  @ApiResponse({ status: 403, type: ErrorResponseDto })
  @ApiResponse({ status: 404, type: ErrorResponseDto })
  remove(@Param('id', ParseIntPipe) id: number): Promise<void> {
    return this.domains.remove(id);
  }
}
