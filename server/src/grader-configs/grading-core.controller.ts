import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiProperty, ApiResponse } from '@nestjs/swagger';
import { GRADING_CORE_VERSION } from '@stepladder/grading-core';
import { Public } from '../common/decorators/public.decorator';

export class GradingCoreVersionDto {
  @ApiProperty({
    description:
      'Version of the grading pipeline this server runs; the desktop grader app compares it with its own',
    example: '1.0.0',
  })
  version!: string;
}

@Controller('grading-core')
export class GradingCoreController {
  @Public()
  @Get('version')
  @ApiOperation({
    summary: 'The grading pipeline version this server grades with',
  })
  @ApiResponse({ status: 200, type: GradingCoreVersionDto })
  version(): GradingCoreVersionDto {
    return { version: GRADING_CORE_VERSION };
  }
}
