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
  Res,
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
import type { Response } from 'express';
import { streamLiveOutput } from './liveOutputStream';
import { Roles } from '../auth/roles.decorator';
import { Role } from '../users/enums/role.enum';
import { CurrentUser } from '../common/decorators/currentUser.decorator';
import { type JwtPayload } from '../common/types/JwtPayload.interface';
import { ZipUploadInterceptor } from '../common/uploads/zip-upload.interceptor';
import { ZipFilePipe } from '../common/uploads/zip-file.pipe';
import { LabsService } from './labs.service';
import { LabStepsService } from './lab-steps.service';
import {
  LabStepAssignmentOptionDto,
  LabStepOptionDto,
  LabStepTargetsDto,
  SaveLabToStepDto,
  SavedLabToStepDto,
} from './dto/lab-step.dto';
import {
  CheckpointDiffDto,
  CheckpointFileDiffDto,
  CheckpointFileDto,
  CheckpointTreeDto,
  CheckLabGraderDto,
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
  constructor(
    private readonly labs: LabsService,
    private readonly labSteps: LabStepsService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'My playground labs, most recently opened first' })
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

  @Post(':id/visit')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Record that you opened a lab',
    description: 'Puts the lab first in your lab list.',
  })
  @ApiResponse({ status: 204, description: 'The visit has been recorded.' })
  recordVisit(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.labs.recordVisit(id, user);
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

  @Get(':id/samples/:sampleId/file')
  @ApiOperation({
    summary:
      "Download a sample: the zip or file as uploaded, or a text sample's answer as .txt",
  })
  @ApiProduces('application/octet-stream')
  async downloadSample(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
    @Param('sampleId', ParseIntPipe) sampleId: number,
  ): Promise<StreamableFile> {
    const file = await this.labs.sampleFile(id, sampleId, user);
    const disposition = `attachment; filename="${file.name.replace(/[^ -~]|"/g, '_')}"`;
    if (file.kind === 'text') {
      return new StreamableFile(Buffer.from(file.content, 'utf8'), {
        type: 'text/plain; charset=utf-8',
        disposition,
      });
    }
    return new StreamableFile(createReadStream(file.path), {
      type: file.name.toLowerCase().endsWith('.zip')
        ? 'application/zip'
        : 'application/octet-stream',
      disposition,
    });
  }

  @Put(':id/samples/:sampleId/file')
  @ApiOperation({
    summary:
      "Replace a zip or file sample's upload, keeping its name, expected score and runs",
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  @ApiResponse({ status: 200, type: LabSampleDto })
  @UseInterceptors(ZipUploadInterceptor)
  replaceSampleFile(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
    @Param('sampleId', ParseIntPipe) sampleId: number,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    return this.labs.replaceSampleFile(id, sampleId, user, file);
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

  @Post(':id/check')
  @ApiOperation({
    summary: 'Check that the grader works with the submission kept apart',
    description:
      "Queues a run; its result is the lab's graderCheck once the run finishes. Steps the lab is saved to after a pass grade each submission in a container of its own.",
  })
  @ApiResponse({ status: 201, type: LabRunsResponseDto })
  checkGrader(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CheckLabGraderDto,
  ) {
    return this.labs.checkGrader(id, user, dto.sampleId);
  }

  @Post(':id/check/confirmation')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Confirm that the grader never runs the shared files its check could not test',
  })
  @ApiResponse({ status: 200, type: LabDto })
  confirmCheck(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.labs.confirmCheck(id, user);
  }

  @Get(':id/runs')
  @ApiQuery({ name: 'sampleId', required: false, type: Number })
  @ApiResponse({ status: 200, type: LabRunsResponseDto })
  runs(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
    @Query('sampleId', new ParseIntPipe({ optional: true })) sampleId?: number,
  ) {
    return this.labs.runs(id, user, sampleId);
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

  @Get(':id/runs/:runId/checkpoints/:name/tree')
  @ApiOperation({
    summary: "Every entry in one of the run's workspace checkpoints",
  })
  @ApiResponse({ status: 200, type: CheckpointTreeDto })
  checkpointTree(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
    @Param('runId', ParseIntPipe) runId: number,
    @Param('name') name: string,
  ) {
    return this.labs.checkpointTree(id, runId, name, user);
  }

  @Get(':id/runs/:runId/checkpoints/:name/file')
  @ApiOperation({
    summary: 'One file from a workspace checkpoint (first 1 MB)',
  })
  @ApiQuery({ name: 'path', required: true, type: String })
  @ApiResponse({ status: 200, type: CheckpointFileDto })
  checkpointFile(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
    @Param('runId', ParseIntPipe) runId: number,
    @Param('name') name: string,
    @Query('path') filePath?: string,
  ) {
    return this.labs.checkpointFileContent(
      id,
      runId,
      name,
      filePath ?? '',
      user,
    );
  }

  @Get(':id/runs/:runId/output/stream')
  @ApiOperation({
    summary:
      "The grader's output as it runs, as server-sent events (LiveEntry JSON); ends with a done event",
  })
  @ApiProduces('text/event-stream')
  async streamOutput(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
    @Param('runId', ParseIntPipe) runId: number,
    @Res() res: Response,
  ): Promise<void> {
    const stillRunning = await this.labs.runLiveCheck(id, runId, user);
    await streamLiveOutput(res, runId, stillRunning);
  }

  @Get(':id/runs/:runId/checkpoints/:name/download')
  @ApiOperation({ summary: 'Download a workspace checkpoint as a .tar.gz' })
  @ApiProduces('application/gzip')
  async downloadCheckpoint(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
    @Param('runId', ParseIntPipe) runId: number,
    @Param('name') name: string,
  ): Promise<StreamableFile> {
    const file = await this.labs.checkpointFile(id, runId, name, user);
    return new StreamableFile(createReadStream(file), {
      type: 'application/gzip',
      disposition: `attachment; filename="run-${runId}-${name}.tar.gz"`,
    });
  }

  @Get(':id/runs/:runId/checkpoint-diff')
  @ApiOperation({
    summary: 'What the grader changed in the workspace (before vs after)',
  })
  @ApiResponse({ status: 200, type: CheckpointDiffDto })
  checkpointDiff(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
    @Param('runId', ParseIntPipe) runId: number,
  ) {
    return this.labs.checkpointDiff(id, runId, user);
  }

  @Get(':id/runs/:runId/checkpoint-diff/file')
  @ApiOperation({ summary: 'A unified diff of one file, before vs after' })
  @ApiQuery({ name: 'path', required: true, type: String })
  @ApiResponse({ status: 200, type: CheckpointFileDiffDto })
  checkpointFileDiff(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
    @Param('runId', ParseIntPipe) runId: number,
    @Query('path') filePath?: string,
  ) {
    return this.labs.checkpointFileDiff(id, runId, filePath ?? '', user);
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

  @Get('step-targets/courses/:courseId')
  @ApiOperation({ summary: 'Assignments a lab can be saved to in a course' })
  @ApiResponse({ status: 200, type: [LabStepAssignmentOptionDto] })
  stepTargetAssignments(
    @CurrentUser() user: JwtPayload,
    @Param('courseId', ParseIntPipe) courseId: number,
  ) {
    return this.labSteps.targetAssignments(courseId, user);
  }

  @Get('step-targets/assignments/:assignmentId')
  @ApiOperation({ summary: 'Steps a lab can be saved to in an assignment' })
  @ApiResponse({ status: 200, type: [LabStepOptionDto] })
  stepTargetSteps(
    @CurrentUser() user: JwtPayload,
    @Param('assignmentId', ParseIntPipe) assignmentId: number,
  ) {
    return this.labSteps.targetSteps(assignmentId, user);
  }

  @Get(':id/step-targets')
  @ApiOperation({
    summary: 'The configs and courses you teach the lab can be saved to',
  })
  @ApiResponse({ status: 200, type: LabStepTargetsDto })
  stepTargets(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.labSteps.targets(id, user);
  }

  @Post(':id/save-to-step')
  @ApiOperation({
    summary:
      "Put the lab's grader zip, build command and settings on an existing step or a new draft step",
  })
  @ApiResponse({ status: 201, type: SavedLabToStepDto })
  saveToStep(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: SaveLabToStepDto,
  ) {
    return this.labSteps.save(id, user, dto);
  }
}
