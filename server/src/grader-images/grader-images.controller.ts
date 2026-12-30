import { Controller, Get, Param, ParseIntPipe } from '@nestjs/common';
import { ApiOperation, ApiParam, ApiResponse } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/currentUser.decorator';
import { type JwtPayload } from '../common/types/JwtPayload.interface';
import { ErrorResponseDto } from '../common/dto/error-response.dto';
import { GraderImageBuildsService } from './grader-image-builds.service';
import {
  GraderImageBuildDto,
  StepGraderBuildDto,
} from './dto/grader-image-build.dto';

// Teachers and platform admins (checked in the service); platform viewers can open a build
@Controller('grader-image-builds')
export class GraderImagesController {
  constructor(private readonly builds: GraderImageBuildsService) {}

  @Get('steps/:stepId')
  @ApiOperation({
    summary:
      "The image an autograded step's runs use (course teacher or admin)",
  })
  @ApiParam({ name: 'stepId', type: Number })
  @ApiResponse({ status: 200, type: StepGraderBuildDto })
  @ApiResponse({ status: 404, type: ErrorResponseDto })
  forStep(
    @CurrentUser() user: JwtPayload,
    @Param('stepId', ParseIntPipe) stepId: number,
  ): Promise<StepGraderBuildDto> {
    return this.builds.forStep(stepId, user);
  }

  @Get(':id')
  @ApiOperation({ summary: 'One setup or grader image build, with its log' })
  @ApiParam({ name: 'id', type: Number })
  @ApiResponse({ status: 200, type: GraderImageBuildDto })
  @ApiResponse({ status: 404, type: ErrorResponseDto })
  findOne(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<GraderImageBuildDto> {
    return this.builds.findOne(id, user);
  }
}
