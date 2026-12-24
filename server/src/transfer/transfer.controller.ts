import {
  Controller,
  Get,
  Post,
  Query,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import {
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiProduces,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Roles } from '../auth/roles.decorator';
import { CurrentUser } from '../common/decorators/currentUser.decorator';
import { ErrorResponseDto } from '../common/dto/error-response.dto';
import { type JwtPayload } from '../common/types/JwtPayload.interface';
import { ZipUploadInterceptor } from '../common/uploads/zip-upload.interceptor';
import { Role } from '../users/enums/role.enum';
import {
  TransferExportSummaryDto,
  TransferImportResultDto,
  TransferOptionsDto,
  TransferSelectionDto,
} from './dto/transfer.dto';
import { TransferExportService } from './transfer-export.service';
import { TransferImportService } from './transfer-import.service';

/** Moves a teacher's own courses, labs and grader configs between servers as a file. */
@ApiTags('transfer')
@Controller('transfer')
@Roles(Role.TEACHER)
export class TransferController {
  constructor(
    private readonly exports: TransferExportService,
    private readonly imports: TransferImportService,
  ) {}

  @Get('options')
  @ApiOperation({ summary: 'Your courses, labs and grader configs to export' })
  @ApiResponse({ status: 200, type: TransferOptionsDto })
  options(@CurrentUser() user: JwtPayload): Promise<TransferOptionsDto> {
    return this.exports.options(user);
  }

  @Get('export/summary')
  @ApiOperation({
    summary: "An export's name, size and anything it would leave out",
  })
  @ApiResponse({ status: 200, type: TransferExportSummaryDto })
  @ApiResponse({ status: 404, type: ErrorResponseDto })
  summary(
    @CurrentUser() user: JwtPayload,
    @Query() selection: TransferSelectionDto,
  ): Promise<TransferExportSummaryDto> {
    return this.exports.summary(user, selection);
  }

  @Get('export')
  @ApiOperation({
    summary: 'Download courses, labs and grader configs as one file',
    description:
      'Holds no student data: members, submissions and grades are left out.',
  })
  @ApiProduces('application/octet-stream')
  @ApiResponse({ status: 200, description: 'A .stepladder file' })
  @ApiResponse({ status: 404, type: ErrorResponseDto })
  async export(
    @CurrentUser() user: JwtPayload,
    @Query() selection: TransferSelectionDto,
  ): Promise<StreamableFile> {
    const { fileName, stream } = await this.exports.export(user, selection);
    return new StreamableFile(stream, {
      type: 'application/octet-stream',
      disposition: `attachment; filename="${fileName}"`,
    });
  }

  @Post('import')
  @ApiOperation({
    summary: 'Create everything in an export file, owned by you',
    description:
      'Nothing you already have is changed. If any of it fails, none of it is created.',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  @ApiResponse({ status: 201, type: TransferImportResultDto })
  @ApiResponse({ status: 400, type: ErrorResponseDto })
  @ApiResponse({ status: 413, type: ErrorResponseDto })
  @UseInterceptors(ZipUploadInterceptor)
  import(
    @CurrentUser() user: JwtPayload,
    @UploadedFile() file?: Express.Multer.File,
  ): Promise<TransferImportResultDto> {
    return this.imports.import(user, file);
  }
}
