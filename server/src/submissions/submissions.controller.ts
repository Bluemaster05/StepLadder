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
} from '@nestjs/common';
import { SubmissionsService } from './submissions.service';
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
  ApiResponse,
} from '@nestjs/swagger';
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
