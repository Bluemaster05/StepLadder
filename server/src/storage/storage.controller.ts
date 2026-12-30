import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
} from '@nestjs/common';
import { ApiOperation, ApiParam, ApiResponse } from '@nestjs/swagger';
import { PlatformViewers, Roles } from '../auth/roles.decorator';
import { Role } from '../users/enums/role.enum';
import { CurrentUser } from '../common/decorators/currentUser.decorator';
import { type JwtPayload } from '../common/types/JwtPayload.interface';
import { ErrorResponseDto } from '../common/dto/error-response.dto';
import { StorageService } from './storage.service';
import {
  PruneLabRunsResultDto,
  RemoveImageDto,
  StorageOverviewDto,
  StorageUserDto,
} from './dto/storage.dto';

/** The platform storage page: disk, Docker and database use, and freeing space. */
@Controller('admin/storage')
@Roles(Role.PLATFORM_ADMIN)
export class AdminStorageController {
  constructor(private readonly storage: StorageService) {}

  @Get()
  @PlatformViewers()
  @ApiOperation({
    summary:
      'Disk, Docker and database use, by category, person, course and lab (platform admins and viewers)',
  })
  @ApiResponse({ status: 200, type: StorageOverviewDto })
  @ApiResponse({ status: 403, type: ErrorResponseDto })
  overview(): Promise<StorageOverviewDto> {
    return this.storage.overview();
  }

  @Get('users/:userId')
  @PlatformViewers()
  @ApiOperation({
    summary: "One person's storage (platform admins and viewers)",
  })
  @ApiParam({ name: 'userId', type: Number })
  @ApiResponse({ status: 200, type: StorageUserDto })
  @ApiResponse({ status: 404, type: ErrorResponseDto })
  forUser(
    @Param('userId', ParseIntPipe) userId: number,
  ): Promise<StorageUserDto> {
    return this.storage.forUser(userId);
  }

  @Post('refresh')
  @HttpCode(202)
  @ApiOperation({
    summary:
      'Measure files and Docker again (platform admins only). Returns before they finish.',
  })
  @ApiResponse({ status: 202 })
  async refresh(): Promise<void> {
    await this.storage.refresh();
  }

  @Post('images/remove')
  @HttpCode(202)
  @ApiOperation({
    summary:
      'Remove an image from the Docker cache now, ignoring the prune cutoff (platform admins only)',
    description:
      'Queued for the worker. A run that needs the image builds it again. An image a container still uses is kept.',
  })
  @ApiResponse({ status: 202 })
  @ApiResponse({ status: 400, type: ErrorResponseDto })
  @ApiResponse({ status: 404, type: ErrorResponseDto })
  async removeImage(@Body() dto: RemoveImageDto): Promise<void> {
    await this.storage.removeImage(dto.imageId);
  }

  @Post('images/prune-dangling')
  @HttpCode(202)
  @ApiOperation({
    summary:
      'Remove dangling images and unused build cache (platform admins only)',
  })
  @ApiResponse({ status: 202 })
  async pruneDangling(): Promise<void> {
    await this.storage.pruneDangling();
  }
}

/** A teacher's own storage, and cleaning up their labs. */
@Controller('storage')
@Roles(Role.TEACHER, Role.PLATFORM_ADMIN)
export class StorageController {
  constructor(private readonly storage: StorageService) {}

  @Get('me')
  @ApiOperation({
    summary:
      'The space your labs, configs, courses and uploads use (teachers and admins)',
  })
  @ApiResponse({ status: 200, type: StorageUserDto })
  mine(@CurrentUser() user: JwtPayload): Promise<StorageUserDto> {
    return this.storage.forUser(user.id);
  }

  @Post('labs/:labId/prune-runs')
  @ApiOperation({
    summary:
      "Delete a lab's finished runs except each sample's newest, with their checkpoints and logs (the lab's owner or an admin)",
  })
  @ApiParam({ name: 'labId', type: Number })
  @ApiResponse({ status: 201, type: PruneLabRunsResultDto })
  @ApiResponse({ status: 404, type: ErrorResponseDto })
  pruneLabRuns(
    @Param('labId', ParseIntPipe) labId: number,
    @CurrentUser() user: JwtPayload,
  ): Promise<PruneLabRunsResultDto> {
    return this.storage.pruneLabRuns(labId, user);
  }
}
