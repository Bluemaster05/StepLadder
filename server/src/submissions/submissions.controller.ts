import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  ParseIntPipe,
  UseInterceptors,
  UploadedFile,
  MaxFileSizeValidator,
  Query,
  ParseArrayPipe,
  BadRequestException,
} from '@nestjs/common';
import {
  MAX_STATUS_IDS_PER_REQUEST,
  SubmissionsService,
} from './submissions.service';
import { CreateSubmissionDto } from './dto/create-submission.dto';
import { UpdateSubmissionDto } from './dto/update-submission.dto';
import { CheckoffStepDto } from './dto/checkoff-step.dto';
import { Submission } from './entities/submission.entity';
import { CourseRoles } from '../auth/course-roles.decorator';
import { CourseMembershipRole } from '../courses/enums/course-membership-role.enum';
import { CurrentUser } from '../common/decorators/currentUser.decorator';
import { type JwtPayload } from '../common/types/JwtPayload.interface';
import { FileInterceptor } from '@nestjs/platform-express';
import { type Express } from 'express';
import { StudentUploadPipe } from './pipes/student-upload.pipe';
import { memoryStorage } from 'multer';
import {
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
} from '@nestjs/swagger';
import { GradingStatusResponseDto } from './dto/grading-status-response.dto';
import { SubmissionResponseDto } from './dto/submission-response.dto';
import { ErrorResponseDto } from '../common/dto/error-response.dto';

@Controller('submissions')
export class SubmissionsController {
  constructor(private readonly submissionsService: SubmissionsService) {}

  @Post()
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage() }))
  @CourseRoles(CourseMembershipRole.STUDENT)
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Create a new submission' })
  @ApiBody({
    description:
      'The data for creating a new submission. The file field should be a zip file containing the submitted files.',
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
    @UploadedFile(new StudentUploadPipe()) file?: Express.Multer.File,
  ) {
    return this.submissionsService.create(createSubmissionDto, user, file);
  }

  @Get()
  @ApiOperation({ summary: 'Find all submissions for the current user' })
  @ApiResponse({
    status: 200,
    description: 'Returns all submissions for the current user.',
    type: [SubmissionResponseDto],
  })
  @ApiResponse({
    status: 401,
    description:
      'Unauthorized. Authentication is required to view submissions.',
    type: ErrorResponseDto,
  })
  findAll(@CurrentUser() user: JwtPayload): Promise<Submission[]> {
    return this.submissionsService.findAll(user);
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
    summary: 'Re-run the autograder for a submission whose grading failed',
    description:
      'Only allowed when the status is ERROR. Queues a new grading job; the student is not charged another attempt.',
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
      'Conflict. The step is not autograded, or the submission is not in the ERROR status.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 503,
    description: 'Service Unavailable. The grading queue could not be reached.',
    type: ErrorResponseDto,
  })
  @CourseRoles(CourseMembershipRole.TEACHING_ASSISTANT)
  regrade(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.submissionsService.regrade(id, user);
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
  findOne(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.submissionsService.findOne(id, user);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Used to grade a submission' })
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
    description:
      'Conflict. The submission cannot be updated because it has already been graded.',
    type: ErrorResponseDto,
  })
  @CourseRoles(CourseMembershipRole.TEACHING_ASSISTANT)
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() updateSubmissionDto: UpdateSubmissionDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.submissionsService.update(id, updateSubmissionDto, user);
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
  @CourseRoles(CourseMembershipRole.TEACHING_ASSISTANT)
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
  checkoff(
    @Param('submissionId', ParseIntPipe) submissionId: number,
    @Body() checkoffDto: CheckoffStepDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.submissionsService.checkoff(submissionId, checkoffDto, user);
  }
}
