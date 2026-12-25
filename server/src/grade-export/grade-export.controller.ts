import {
  Controller,
  Get,
  Param,
  ParseIntPipe,
  StreamableFile,
} from '@nestjs/common';
import {
  ApiOperation,
  ApiParam,
  ApiProduces,
  ApiResponse,
} from '@nestjs/swagger';
import { Roles } from '../auth/roles.decorator';
import { CurrentUser } from '../common/decorators/currentUser.decorator';
import { ErrorResponseDto } from '../common/dto/error-response.dto';
import { type JwtPayload } from '../common/types/JwtPayload.interface';
import { Role } from '../users/enums/role.enum';
import { GradeExportService } from './grade-export.service';

@Controller('courses')
export class GradeExportController {
  constructor(private readonly gradeExport: GradeExportService) {}

  @Get(':id/grades/export')
  @Roles(Role.TEACHER)
  @ApiOperation({
    summary: "Download a course's students and grades as a CSV file",
    description:
      'One row per student and one column per published assignment, without draft steps. An assignment with nothing graded yet is blank.',
  })
  @ApiParam({ name: 'id', description: 'The ID of the course', type: Number })
  @ApiProduces('text/csv')
  @ApiResponse({
    status: 200,
    description: 'A CSV file',
    schema: { type: 'string', format: 'binary' },
  })
  @ApiResponse({ status: 403, type: ErrorResponseDto })
  @ApiResponse({ status: 404, type: ErrorResponseDto })
  async export(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: JwtPayload,
  ): Promise<StreamableFile> {
    const { fileName, csv } = await this.gradeExport.export(id, user);
    return new StreamableFile(Buffer.from(csv, 'utf8'), {
      type: 'text/csv; charset=utf-8',
      disposition: `attachment; filename="${fileName}"`,
    });
  }
}
