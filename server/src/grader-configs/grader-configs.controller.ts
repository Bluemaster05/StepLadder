import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiParam, ApiResponse } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/currentUser.decorator';
import { type JwtPayload } from '../common/types/JwtPayload.interface';
import { ErrorResponseDto } from '../common/dto/error-response.dto';
import { PageQueryDto } from '../common/dto/page.dto';
import { PlatformViewers, Roles } from '../auth/roles.decorator';
import { Role } from '../users/enums/role.enum';
import { GraderConfigsService } from './grader-configs.service';
import {
  CheckConfirmationsDto,
  CheckConfirmationsQueryDto,
  CreateGraderConfigDto,
  GraderConfigExportDto,
  GraderConfigResponseDto,
  GraderConfigUsageDto,
  GraderLimitsDto,
  UpdateGraderConfigDto,
  UpdateGraderLimitsDto,
} from './dto/grader-config.dto';
import { GraderConfigBuildsDto } from '../grader-images/dto/grader-image-build.dto';

// Teachers and platform admins (checked in the service); platform viewers can read. Other TAs
// and students get 403
@Controller('grader-configs')
export class GraderConfigsController {
  constructor(private readonly graderConfigsService: GraderConfigsService) {}

  @Get()
  @ApiOperation({
    summary: "The app default config and the current teacher's own configs",
  })
  @ApiResponse({ status: 200, type: [GraderConfigResponseDto] })
  @ApiResponse({ status: 403, type: ErrorResponseDto })
  list(@CurrentUser() user: JwtPayload): Promise<GraderConfigResponseDto[]> {
    return this.graderConfigsService.list(user);
  }

  @Get('limits')
  @ApiOperation({
    summary: 'Platform caps on time and memory, and the approved images',
  })
  @ApiResponse({ status: 200, type: GraderLimitsDto })
  limits(@CurrentUser() user: JwtPayload): Promise<GraderLimitsDto> {
    return this.graderConfigsService.limits(user);
  }

  @Patch('limits')
  @Roles(Role.PLATFORM_ADMIN)
  @ApiOperation({ summary: 'Change the platform caps (platform admins only)' })
  @ApiResponse({ status: 200, type: GraderLimitsDto })
  @ApiResponse({ status: 403, type: ErrorResponseDto })
  updateLimits(
    @CurrentUser() user: JwtPayload,
    @Body() dto: UpdateGraderLimitsDto,
  ): Promise<GraderLimitsDto> {
    return this.graderConfigsService.updateLimits(user, dto);
  }

  @Post()
  @ApiOperation({
    summary: 'Create a grader config owned by the current teacher',
  })
  @ApiResponse({ status: 201, type: GraderConfigResponseDto })
  @ApiResponse({ status: 400, type: ErrorResponseDto })
  create(
    @CurrentUser() user: JwtPayload,
    @Body() dto: CreateGraderConfigDto,
  ): Promise<GraderConfigResponseDto> {
    return this.graderConfigsService.create(user, dto);
  }

  @Post('import')
  @ApiOperation({
    summary:
      'Create a config owned by the current teacher from an exported JSON file',
  })
  @ApiResponse({ status: 201, type: GraderConfigResponseDto })
  @ApiResponse({ status: 400, type: ErrorResponseDto })
  importConfig(
    @CurrentUser() user: JwtPayload,
    @Body() file: GraderConfigExportDto,
  ): Promise<GraderConfigResponseDto> {
    return this.graderConfigsService.importConfig(user, file);
  }

  // Declared before :id so "check-confirmations" isn't read as an id
  @Get('check-confirmations')
  @PlatformViewers()
  @ApiOperation({
    summary:
      "Steps graded on a teacher's confirmation about files the grader check could not test, newest first (platform admins and viewers)",
  })
  @ApiResponse({ status: 200, type: CheckConfirmationsDto })
  @ApiResponse({ status: 403, type: ErrorResponseDto })
  checkConfirmations(
    @Query() query: CheckConfirmationsQueryDto,
  ): Promise<CheckConfirmationsDto> {
    return this.graderConfigsService.checkConfirmations(query);
  }

  @Get(':id/export')
  @ApiOperation({
    summary: 'The config as a JSON file to keep with a grader and import later',
  })
  @ApiParam({ name: 'id', type: Number })
  @ApiResponse({ status: 200, type: GraderConfigExportDto })
  @ApiResponse({ status: 404, type: ErrorResponseDto })
  exportConfig(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<GraderConfigExportDto> {
    return this.graderConfigsService.exportConfig(id, user);
  }

  @Get(':id')
  @ApiParam({ name: 'id', type: Number })
  @ApiResponse({ status: 200, type: GraderConfigResponseDto })
  @ApiResponse({ status: 404, type: ErrorResponseDto })
  findOne(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<GraderConfigResponseDto> {
    return this.graderConfigsService.findOne(id, user);
  }

  @Get(':id/usage')
  @ApiOperation({
    summary: "Steps in the current teacher's courses that use this config",
  })
  @ApiParam({ name: 'id', type: Number })
  @ApiResponse({ status: 200, type: GraderConfigUsageDto })
  usage(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
    @Query() query: PageQueryDto,
  ): Promise<GraderConfigUsageDto> {
    return this.graderConfigsService.usage(id, user, query);
  }

  @Get(':id/builds')
  @ApiOperation({
    summary:
      "The config's setup image and the image each using step runs on, with build status",
  })
  @ApiParam({ name: 'id', type: Number })
  @ApiResponse({ status: 200, type: GraderConfigBuildsDto })
  builds(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
    @Query() query: PageQueryDto,
  ): Promise<GraderConfigBuildsDto> {
    return this.graderConfigsService.builds(id, user, query);
  }

  @Post(':id/rebuild')
  @HttpCode(200)
  @ApiOperation({
    summary:
      "Build the config's setup and grader images again from scratch (config owner, or admins for the default)",
  })
  @ApiParam({ name: 'id', type: Number })
  @ApiResponse({ status: 200, type: GraderConfigBuildsDto })
  @ApiResponse({ status: 403, type: ErrorResponseDto })
  rebuild(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<GraderConfigBuildsDto> {
    return this.graderConfigsService.rebuild(id, user);
  }

  @Patch(':id')
  @ApiOperation({
    summary:
      'Change a config. The app default can only be changed by platform admins.',
  })
  @ApiParam({ name: 'id', type: Number })
  @ApiResponse({ status: 200, type: GraderConfigResponseDto })
  @ApiResponse({ status: 400, type: ErrorResponseDto })
  @ApiResponse({ status: 403, type: ErrorResponseDto })
  update(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateGraderConfigDto,
  ): Promise<GraderConfigResponseDto> {
    return this.graderConfigsService.update(id, user, dto);
  }

  @Post(':id/duplicate')
  @ApiOperation({
    summary: 'Copy a config into a new one owned by the current teacher',
  })
  @ApiParam({ name: 'id', type: Number })
  @ApiResponse({ status: 201, type: GraderConfigResponseDto })
  duplicate(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<GraderConfigResponseDto> {
    return this.graderConfigsService.duplicate(id, user);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete one of your configs that no step uses' })
  @ApiParam({ name: 'id', type: Number })
  @ApiResponse({ status: 204 })
  @ApiResponse({ status: 409, type: ErrorResponseDto })
  remove(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<void> {
    return this.graderConfigsService.remove(id, user);
  }
}
