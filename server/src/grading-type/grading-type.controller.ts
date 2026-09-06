import { Controller, Get, Param, ParseIntPipe } from '@nestjs/common';
import { GradingTypeService } from './grading-type.service';
import { ApiOperation, ApiResponse } from '@nestjs/swagger';
import { GradingTypeResponseDto } from './dto/grading-type-response.dto';
import { ErrorResponseDto } from '../common/dto/error-response.dto';

@Controller('grading-type')
export class GradingTypeController {
  constructor(private readonly gradingTypeService: GradingTypeService) {}

  @Get()
  @ApiOperation({ summary: 'Get all grading types' })
  @ApiResponse({
    status: 200,
    description: 'List of all grading types',
    type: [GradingTypeResponseDto],
  })
  @ApiResponse({
    status: 401,
    description:
      'Unauthorized. Authentication is required to view grading types.',
    type: ErrorResponseDto,
  })
  findAll() {
    return this.gradingTypeService.findAll();
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a specific grading type by ID' })
  @ApiResponse({
    status: 200,
    description: 'The requested grading type',
    type: GradingTypeResponseDto,
  })
  @ApiResponse({
    status: 401,
    description:
      'Unauthorized. Authentication is required to view a grading type.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Not Found. The specified grading type does not exist.',
    type: ErrorResponseDto,
  })
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.gradingTypeService.findOne(id);
  }
}
