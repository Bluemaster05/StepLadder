import {
  Controller,
  Get,
  HttpCode,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  ParseIntPipe,
  UseInterceptors,
  UploadedFile,
  Query,
  Res,
  StreamableFile,
  ParseArrayPipe,
  BadRequestException,
  ParseBoolPipe,
} from '@nestjs/common';
import {
  MAX_STATUS_IDS_PER_REQUEST,
  SubmissionsService,
} from './submissions.service';
import { CreateSubmissionDto } from './dto/create-submission.dto';
import { UpdateSubmissionDto } from './dto/update-submission.dto';
import { CheckoffStepDto } from './dto/checkoff-step.dto';
import { CourseRoles } from '../auth/course-roles.decorator';
import { CourseMembershipRole } from '../courses/enums/course-membership-role.enum';
import { CurrentUser } from '../common/decorators/currentUser.decorator';
import { type JwtPayload } from '../common/types/JwtPayload.interface';
import { type Express, type Response } from 'express';
import { createReadStream } from 'fs';
import { isInlineType } from '../assignments/attachments/attachment-file.pipe';
import { SubmissionUploadInterceptor } from './submission-upload.interceptor';
import {
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiParam,
  ApiProduces,
  ApiQuery,
  ApiResponse,
} from '@nestjs/swagger';
import { GradingStatusResponseDto } from './dto/grading-status-response.dto';
import {
  SubmissionResponseDto,
  withGraderSummary,
} from './dto/submission-response.dto';
import {
  ZipFileDto,
  ZipFileQueryDto,
  ZipTreeDto,
} from '../common/zip/dto/zip.dto';
import { ErrorResponseDto } from '../common/dto/error-response.dto';

@Controller('submissions')
export class SubmissionsController {
  constructor(private readonly submissionsService: SubmissionsService) {}

  @Post()
  @UseInterceptors(SubmissionUploadInterceptor)
  @CourseRoles(CourseMembershipRole.STUDENT)
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Create a new submission' })
  @ApiBody({
    description:
      'The data for creating a new submission. Code upload steps take a zip in the file field; file steps take one image, PDF, document, text or zip file.',
    type: CreateSubmissionDto,
  })
  @ApiResponse({
    status: 201,
    description: 'The submission has been successfully created.',
    type: SubmissionResponseDto,
  })
  @ApiResponse({
    status: 400,
    description:
      'Bad Request. Invalid data provided for creating a submission.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 401,
    description:
      'Unauthorized. Authentication is required to create a submission.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 403,
    description: 'Forbidden. Only students can create submissions.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Not Found. The specified step does not exist.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 409,
    description: 'Conflict. A submission already exists for the step and user.',
    type: ErrorResponseDto,
  })
  create(
    @CurrentUser() user: JwtPayload,
    @Body() createSubmissionDto: CreateSubmissionDto,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    return this.submissionsService.create(createSubmissionDto, user, file);
  }

  // Declared before GET :id so "status" isn't parsed as an id
  @Get('status')
  @ApiOperation({
    summary: 'Get the grading status of several submissions at once',
    description: `Meant for polling. Submissions that don't exist or that the user can't see are left out.
      Students see their own submissions; teachers and TAs see submissions in their courses.`,
  })
  @ApiQuery({
    name: 'ids',
    description: `Comma-separated submission IDs (max ${MAX_STATUS_IDS_PER_REQUEST})`,
    example: '1,2,3',
    type: String,
  })
  @ApiResponse({
    status: 200,
    description: 'Returns the grading status of each visible submission.',
    type: [GradingStatusResponseDto],
  })
  @ApiResponse({
    status: 400,
    description: 'Bad Request. ids is missing, not numeric, or too long.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized. Authentication is required.',
    type: ErrorResponseDto,
  })
  findGradingStatuses(
    @Query('ids', new ParseArrayPipe({ items: Number, separator: ',' }))
    ids: number[],
    @CurrentUser() user: JwtPayload,
  ): Promise<GradingStatusResponseDto[]> {
    if (ids.length > MAX_STATUS_IDS_PER_REQUEST) {
      throw new BadRequestException(
        `At most ${MAX_STATUS_IDS_PER_REQUEST} ids can be requested at once`,
      );
    }
    if (ids.some((id) => !Number.isInteger(id) || id <= 0)) {
      throw new BadRequestException('ids must be positive integers');
    }
    return this.submissionsService.getGradingStatuses(ids, user);
  }

  @Get(':id/file')
  @ApiOperation({
    summary:
      'Open or download the file handed in with a submission. Images and PDFs open in place unless download=true.',
  })
  @ApiParam({ name: 'id', type: Number })
  @ApiQuery({ name: 'download', required: false, type: Boolean })
  @ApiProduces('application/octet-stream')
  @ApiResponse({ status: 200, description: 'The file' })
  @ApiResponse({ status: 404, type: ErrorResponseDto })
  async file(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
    @Query('download', new ParseBoolPipe({ optional: true }))
    download: boolean | undefined,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const file = await this.submissionsService.submissionFile(id, user);
    // Header values must be Latin-1; filename* carries the exact name
    const asciiName = file.fileName.replace(/[^ -~]|"/g, '_');
    const inline = !download && isInlineType(file.mimeType);
    // The client runs on another port of the same site, so let it embed images
    res.setHeader('Cross-Origin-Resource-Policy', 'same-site');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return new StreamableFile(createReadStream(file.filePath), {
      type: file.mimeType,
      disposition: `${inline ? 'inline' : 'attachment'}; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
    });
  }

  @Get(':id/zip')
  @ApiOperation({ summary: 'List the files inside a submitted zip' })
  @ApiResponse({ status: 200, type: ZipTreeDto })
  @ApiResponse({
    status: 400,
    description: 'The submission is not a zip.',
    type: ErrorResponseDto,
  })
  @ApiResponse({ status: 404, type: ErrorResponseDto })
  @ApiResponse({
    status: 422,
    description: 'The zip is damaged.',
    type: ErrorResponseDto,
  })
  zipTree(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: JwtPayload,
  ): Promise<ZipTreeDto> {
    return this.submissionsService.zipTree(id, user);
  }

  @Get(':id/zip/file')
  @ApiOperation({ summary: 'One file from a submitted zip (first 1 MB)' })
  @ApiResponse({ status: 200, type: ZipFileDto })
  @ApiResponse({
    status: 400,
    description: 'The submission is not a zip, or no path was given.',
    type: ErrorResponseDto,
  })
  @ApiResponse({ status: 404, type: ErrorResponseDto })
  @ApiResponse({
    status: 422,
    description: 'The file is damaged or password protected.',
    type: ErrorResponseDto,
  })
  zipFile(
    @Param('id', ParseIntPipe) id: number,
    @Query() query: ZipFileQueryDto,
    @CurrentUser() user: JwtPayload,
  ): Promise<ZipFileDto> {
    return this.submissionsService.zipFile(id, query.path, user);
  }

  @Get(':id/status')
  @ApiOperation({
    summary: 'Get the grading status of a submission',
    description: `Meant for polling. Returns the status (QUEUED / RUNNING / AWAITING_REVIEW / GRADED / ERROR),
      the error reason if grading failed, and timing: time since submission, time spent queued and time spent grading.
      Stop polling once isFinal is true.`,
  })
  @ApiResponse({
    status: 200,
    description: 'Returns the grading status of the submission.',
    type: GradingStatusResponseDto,
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized. Authentication is required.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 404,
    description:
      'Not Found. The submission does not exist or the user cannot see it.',
    type: ErrorResponseDto,
  })
  findGradingStatus(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: JwtPayload,
  ): Promise<GradingStatusResponseDto> {
    return this.submissionsService.getGradingStatus(id, user);
  }

  @Post(':id/regrade')
  @ApiOperation({
    summary: 'Re-run the autograder for a graded or failed submission',
    description:
      'Only allowed when the status is GRADED or ERROR. Queues a new grading job with the current grader; the student is not charged another attempt.',
  })
  @ApiResponse({
    status: 201,
    description: 'The submission has been queued for grading again.',
    type: SubmissionResponseDto,
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized. Authentication is required.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 403,
    description:
      'Forbidden. Only teachers and teaching assistants can re-run grading.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Not Found. The specified submission does not exist.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 409,
    description:
      'Conflict. The step is not autograded, or the submission is still being graded.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 503,
    description: 'Service Unavailable. The grading queue could not be reached.',
    type: ErrorResponseDto,
  })
  @CourseRoles(CourseMembershipRole.TEACHING_ASSISTANT)
  async regrade(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: JwtPayload,
  ) {
    return withGraderSummary(await this.submissionsService.regrade(id, user));
  }

  @Post(':id/start-grading')
  @HttpCode(204)
  @ApiOperation({
    summary: "Grade a submission now instead of after its step's grading delay",
  })
  @ApiResponse({ status: 204 })
  @ApiResponse({ status: 403, type: ErrorResponseDto })
  @ApiResponse({ status: 404, type: ErrorResponseDto })
  @ApiResponse({
    status: 409,
    description: 'The submission is not waiting on a grading delay.',
    type: ErrorResponseDto,
  })
  @ApiResponse({ status: 503, type: ErrorResponseDto })
  @CourseRoles(CourseMembershipRole.TEACHING_ASSISTANT)
  startGrading(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: JwtPayload,
  ): Promise<void> {
    return this.submissionsService.startGrading(id, user);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Find a specific submission by ID' })
  @ApiResponse({
    status: 200,
    description: 'Returns the requested submission.',
    type: SubmissionResponseDto,
  })
  @ApiResponse({
    status: 401,
    description:
      'Unauthorized. Authentication is required to view a submission.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Not Found. The specified submission does not exist.',
    type: ErrorResponseDto,
  })
  async findOne(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: JwtPayload,
  ) {
    return withGraderSummary(await this.submissionsService.findOne(id, user));
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Used to grade a submission',
    description:
      'Takes the place of autograding that is waiting, delayed or running.',
  })
  @ApiBody({
    description: 'The data for grading a submission',
    type: UpdateSubmissionDto,
  })
  @ApiResponse({
    status: 200,
    description: 'The submission has been successfully updated.',
    type: SubmissionResponseDto,
  })
  @ApiResponse({
    status: 401,
    description:
      'Unauthorized. Authentication is required to update a submission.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 403,
    description:
      'Forbidden. Only teachers and teaching assistants can grade submissions.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Not Found. The specified submission does not exist.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 409,
    description: 'Conflict. The course is archived.',
    type: ErrorResponseDto,
  })
  @CourseRoles(CourseMembershipRole.TEACHING_ASSISTANT)
  async update(
    @Param('id', ParseIntPipe) id: number,
    @Body() updateSubmissionDto: UpdateSubmissionDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return withGraderSummary(
      await this.submissionsService.update(id, updateSubmissionDto, user),
    );
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a specific submission by ID' })
  @ApiResponse({
    status: 200,
    description: 'The submission has been successfully deleted.',
    type: SubmissionResponseDto,
  })
  @ApiResponse({
    status: 401,
    description:
      'Unauthorized. Authentication is required to delete a submission.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 403,
    description:
      'Forbidden. Only teachers and teaching assistants can delete submissions.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Not Found. The specified submission does not exist.',
    type: ErrorResponseDto,
  })
  @CourseRoles()
  remove(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.submissionsService.remove(id, user);
  }
  @Post('checkoff/:submissionId')
  @ApiOperation({
    summary: 'Approve or un-approve a submission for MANUAL_CHECKOFF steps',
  })
  @ApiParam({
    name: 'submissionId',
    description: 'The ID of the submission to approve',
    type: Number,
  })
  @ApiBody({
    description: 'Whether to approve or un-approve the step',
    type: CheckoffStepDto,
  })
  @ApiResponse({
    status: 200,
    description: 'The submission has been approved or un-approved.',
    type: SubmissionResponseDto,
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized. Authentication is required.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 403,
    description:
      'Forbidden. Only teachers and teaching assistants can approve submissions.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Not Found. The specified submission does not exist.',
    type: ErrorResponseDto,
  })
  @CourseRoles(CourseMembershipRole.TEACHING_ASSISTANT)
  async checkoff(
    @Param('submissionId', ParseIntPipe) submissionId: number,
    @Body() checkoffDto: CheckoffStepDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return withGraderSummary(
      await this.submissionsService.checkoff(submissionId, checkoffDto, user),
    );
  }
}
