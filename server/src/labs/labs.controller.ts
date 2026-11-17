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
  Put,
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
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { createReadStream } from 'fs';
import { Roles } from '../auth/roles.decorator';
import { Role } from '../users/enums/role.enum';
import { CurrentUser } from '../common/decorators/currentUser.decorator';
import { type JwtPayload } from '../common/types/JwtPayload.interface';
import { ZipUploadInterceptor } from '../common/uploads/zip-upload.interceptor';
import { ZipFilePipe } from '../common/uploads/zip-file.pipe';
import { LabsService } from './labs.service';
import {
  CreateLabDto,
  CreateLabSampleDto,
  LabDto,
  LabRunDetailDto,
  LabRunsResponseDto,
  LabSampleDto,
  LabSummaryDto,
  RunLabDto,
  SavedLabConfigDto,
  SaveLabConfigDto,
  UpdateLabDto,
  UpdateLabSampleDto,
} from './dto/lab.dto';

/** The grading playground. Teachers only; each teacher sees only their own labs. */
@ApiTags('labs')
@Controller('labs')
@Roles(Role.TEACHER)
export class LabsController {
  constructor(private readonly labs: LabsService) {}

  @Get()
  @ApiOperation({ summary: 'My playground labs, most recently changed first' })
  @ApiResponse({ status: 200, type: [LabSummaryDto] })
  list(@CurrentUser() user: JwtPayload) {
    return this.labs.list(user);
  }

  @Post()
  @ApiOperation({
    summary: 'Start a lab from the app default or a saved config',
  })
  @ApiResponse({ status: 201, type: LabDto })
  create(@CurrentUser() user: JwtPayload, @Body() dto: CreateLabDto) {
    return this.labs.create(user, dto);
  }

  @Get(':id')
  @ApiResponse({ status: 200, type: LabDto })
  findOne(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.labs.findOne(id, user);
  }

  @Patch(':id')
  @ApiOperation({
    summary: "Change the lab's name, settings, build command or points",
  })
  @ApiResponse({ status: 200, type: LabDto })
  update(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateLabDto,
  ) {
    return this.labs.update(id, user, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.labs.remove(id, user);
  }

  @Put(':id/grader')
  @ApiOperation({ summary: "Upload the lab's grader zip" })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  @ApiResponse({ status: 200, type: LabDto })
  @UseInterceptors(ZipUploadInterceptor)
  uploadGrader(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
    @UploadedFile(new ZipFilePipe()) file?: Express.Multer.File,
  ) {
    return this.labs.uploadGrader(id, user, file);
  }

  @Get(':id/grader')
  @ApiOperation({ summary: "Download the lab's grader zip" })
  @ApiProduces('application/zip')
  async downloadGrader(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<StreamableFile> {
    const file = await this.labs.graderPath(id, user);
    return new StreamableFile(createReadStream(file.path), {
      type: 'application/zip',
      disposition: `attachment; filename="${file.name.replace(/[^ -~]|"/g, '_')}"`,
    });
  }

  @Post(':id/samples')
  @ApiOperation({ summary: 'Add a sample submission (zip, file or text)' })
  @ApiConsumes('multipart/form-data')
  @ApiResponse({ status: 201, type: LabSampleDto })
  @UseInterceptors(ZipUploadInterceptor)
  addSample(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CreateLabSampleDto,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    return this.labs.addSample(id, user, dto, file);
  }

  @Patch(':id/samples/:sampleId')
  @ApiResponse({ status: 200, type: LabSampleDto })
  updateSample(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
    @Param('sampleId', ParseIntPipe) sampleId: number,
    @Body() dto: UpdateLabSampleDto,
  ) {
    return this.labs.updateSample(id, sampleId, user, dto);
  }

  @Delete(':id/samples/:sampleId')
  @HttpCode(204)
  removeSample(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
    @Param('sampleId', ParseIntPipe) sampleId: number,
  ) {
    return this.labs.removeSample(id, sampleId, user);
  }

  @Post(':id/runs')
  @ApiOperation({
    summary:
      "Run the lab's current settings and grader on some or all of its samples",
  })
  @ApiResponse({ status: 201, type: LabRunsResponseDto })
  run(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: RunLabDto,
  ) {
    return this.labs.run(id, user, dto);
  }

  @Get(':id/runs')
  @ApiQuery({ name: 'sampleId', required: false, type: Number })
  @ApiResponse({ status: 200, type: LabRunsResponseDto })
  runs(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
    @Query('sampleId') sampleId?: string,
  ) {
    return this.labs.runs(
      id,
      user,
      sampleId === undefined ? undefined : Number(sampleId),
    );
  }

  @Get(':id/runs/:runId')
  @ApiResponse({ status: 200, type: LabRunDetailDto })
  runDetail(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
    @Param('runId', ParseIntPipe) runId: number,
  ) {
    return this.labs.runDetail(id, runId, user);
  }

  @Post(':id/save-config')
  @ApiOperation({
    summary:
      "Save the lab's settings as a new grader config, or onto the config it was started from",
  })
  @ApiResponse({ status: 201, type: SavedLabConfigDto })
  saveConfig(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: SaveLabConfigDto,
  ) {
    return this.labs.saveConfig(id, user, dto);
  }
}
