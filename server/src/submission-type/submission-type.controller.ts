import { Controller, Get, Param, ParseIntPipe } from '@nestjs/common';
import { SubmissionTypeService } from './submission-type.service';
import { ApiOperation, ApiResponse } from '@nestjs/swagger';
import { SubmissionTypeResponseDto } from './dto/submission-type-response.dto';
import { ErrorResponseDto } from '../common/dto/error-response.dto';

@Controller('submission-type')
export class SubmissionTypeController {
  constructor(private readonly submissionTypeService: SubmissionTypeService) {}

  @Get()
  @ApiOperation({ summary: 'Get all submission types' })
  @ApiResponse({
    status: 200,
    description: 'List of all submission types',
    type: [SubmissionTypeResponseDto],
  })
  @ApiResponse({
    status: 401,
    description:
      'Unauthorized. Authentication is required to view submission types.',
    type: ErrorResponseDto,
  })
  findAll() {
    return this.submissionTypeService.findAll();
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a specific submission type by ID' })
  @ApiResponse({
    status: 200,
    description: 'The requested submission type',
    type: SubmissionTypeResponseDto,
  })
  @ApiResponse({
    status: 401,
    description:
      'Unauthorized. Authentication is required to view a submission type.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Not Found. The specified submission type does not exist.',
    type: ErrorResponseDto,
  })
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.submissionTypeService.findOne(id);
  }
}
