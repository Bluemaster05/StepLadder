import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Put,
  Delete,
  ParseIntPipe,
  UseInterceptors,
  UploadedFile,
  Query,
} from '@nestjs/common';
import { StepsService } from './steps.service';
import { CreateStepDto } from './dto/create-step.dto';
import { UpdateStepDto } from './dto/update-step.dto';
import { Roles } from '../auth/roles.decorator';
import { Role } from '../users/enums/role.enum';
import { CourseRoles } from '../auth/course-roles.decorator';
import { CourseMembershipRole } from '../courses/enums/course-membership-role.enum';
import { ZipFilePipe } from '../common/uploads/zip-file.pipe';
import { ZipUploadInterceptor } from '../common/uploads/zip-upload.interceptor';
import { CurrentUser } from '../common/decorators/currentUser.decorator';
import { type JwtPayload } from '../common/types/JwtPayload.interface';
import {
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
} from '@nestjs/swagger';
import { StepResponseDto } from './dto/step-response.dto';
import { ZipFileDto, ZipFileQueryDto } from '../common/zip/dto/zip.dto';
import { GraderFilesDto, UpdateGraderFileDto } from './dto/grader-files.dto';
import { ErrorResponseDto } from '../common/dto/error-response.dto';
import { StepProgressInfoDto } from './dto/step-progression-response.dto';

@Controller('steps')
export class StepsController {
  constructor(private readonly stepsService: StepsService) {}

  @Post()
  @Roles(Role.TEACHER)
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Create a new step' })
  @ApiBody({
    description: 'The data for creating a new step',
    type: CreateStepDto,
  })
  @ApiResponse({
    status: 201,
    description: 'The step has been successfully created.',
    type: StepResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: 'Bad Request. Invalid data provided for creating a step.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized. Authentication is required to create a step.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 403,
    description: 'Forbidden. Only teachers can create steps.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Not Found. The specified assignment does not exist.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 409,
    description:
      'Conflict. A step with the same name already exists for the assignment.',
    type: ErrorResponseDto,
  })
  @UseInterceptors(ZipUploadInterceptor)
  create(
    @Body() createStepDto: CreateStepDto,
    @CurrentUser() user: JwtPayload,
    @UploadedFile(new ZipFilePipe()) file?: Express.Multer.File,
  ) {
    return this.stepsService.create(createStepDto, user, file);
  }

  @Get()
  @ApiOperation({ summary: 'Find all steps' })
  @ApiQuery({
    name: 'assignmentId',
    description: 'The ID of the assignment to filter steps by',
    required: true,
    type: Number,
  })
  @ApiResponse({
    status: 200,
    description: 'Returns all steps.',
    type: [StepResponseDto],
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized. Authentication is required to view steps.',
    type: ErrorResponseDto,
  })
  findAll(
    @Query('assignmentId', new ParseIntPipe()) assignmentId: number,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.stepsService.findAll(user, assignmentId);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a specific step by ID' })
  @ApiParam({ name: 'id', description: 'The ID of the step', type: Number })
  @ApiResponse({
    status: 200,
    description: 'The requested step',
    type: StepResponseDto,
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized. Authentication is required to view a step.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Not Found. The specified step does not exist.',
    type: ErrorResponseDto,
  })
  findOne(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.stepsService.findOneForUser(id, user);
  }

  @Patch(':id')
  @Roles(Role.TEACHER)
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Update an existing step' })
  @ApiParam({ name: 'id', description: 'The ID of the step', type: Number })
  @ApiBody({
    description: 'The data for updating the step',
    type: UpdateStepDto,
  })
  @ApiResponse({
    status: 200,
    description: 'The step has been successfully updated.',
    type: StepResponseDto,
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized. Authentication is required to update a step.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Not Found. The specified step does not exist.',
    type: ErrorResponseDto,
  })
  @UseInterceptors(ZipUploadInterceptor)
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() updateStepDto: UpdateStepDto,
    @CurrentUser() user: JwtPayload,
    @UploadedFile(new ZipFilePipe()) file?: Express.Multer.File,
  ) {
    return this.stepsService.update(id, updateStepDto, user, file);
  }

  @Delete(':id')
  @Roles(Role.TEACHER)
  @ApiOperation({ summary: 'Delete a step' })
  @ApiParam({ name: 'id', description: 'The ID of the step', type: Number })
  @ApiResponse({
    status: 200,
    description: 'The step has been successfully deleted.',
    type: StepResponseDto,
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized. Authentication is required to delete a step.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 403,
    description: 'Forbidden. Only teachers can delete steps.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Not Found. The specified step does not exist.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 409,
    description:
      'Conflict. The step cannot be deleted because it has associated submissions.',
    type: ErrorResponseDto,
  })
  remove(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.stepsService.remove(id, user);
  }

  @Get(':id/grader/files')
  @ApiOperation({ summary: "List the files in a step's grader zip" })
  @ApiResponse({ status: 200, type: GraderFilesDto })
  @ApiResponse({
    status: 403,
    description: "Forbidden. Only the course's teacher and TAs.",
    type: ErrorResponseDto,
  })
  @ApiResponse({ status: 404, type: ErrorResponseDto })
  @ApiResponse({
    status: 422,
    description: 'The zip is damaged.',
    type: ErrorResponseDto,
  })
  graderFiles(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: JwtPayload,
  ): Promise<GraderFilesDto> {
    return this.stepsService.graderFiles(id, user);
  }

  @Get(':id/grader/file')
  @ApiOperation({ summary: "One file from a step's grader zip (first 1 MB)" })
  @ApiResponse({ status: 200, type: ZipFileDto })
  @ApiResponse({
    status: 403,
    description: "Forbidden. Only the course's teacher and TAs.",
    type: ErrorResponseDto,
  })
  @ApiResponse({ status: 404, type: ErrorResponseDto })
  @ApiResponse({
    status: 422,
    description: 'The file is damaged or password protected.',
    type: ErrorResponseDto,
  })
  graderFile(
    @Param('id', ParseIntPipe) id: number,
    @Query() query: ZipFileQueryDto,
    @CurrentUser() user: JwtPayload,
  ): Promise<ZipFileDto> {
    return this.stepsService.graderFile(id, query.path, user);
  }

  @Put(':id/grader/file')
  @Roles(Role.TEACHER)
  @ApiConsumes('multipart/form-data')
  @ApiOperation({
    summary: "Replace the contents of one file in a step's grader zip",
  })
  @ApiBody({ type: UpdateGraderFileDto })
  @ApiResponse({
    status: 200,
    description: 'The step, with its new grader file name.',
    type: StepResponseDto,
  })
  @ApiResponse({ status: 400, type: ErrorResponseDto })
  @ApiResponse({ status: 403, type: ErrorResponseDto })
  @ApiResponse({ status: 404, type: ErrorResponseDto })
  @ApiResponse({
    status: 409,
    description:
      'Conflict. The grader changed since it was read, or is grading submissions.',
    type: ErrorResponseDto,
  })
  @ApiResponse({ status: 413, type: ErrorResponseDto })
  @ApiResponse({
    status: 422,
    description: 'This zip cannot be changed in place.',
    type: ErrorResponseDto,
  })
  @UseInterceptors(ZipUploadInterceptor)
  updateGraderFile(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateGraderFileDto,
    @CurrentUser() user: JwtPayload,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    return this.stepsService.updateGraderFile(id, dto, user, file);
  }

  @Get('progress/:assignmentId')
  @ApiOperation({
    summary: 'Get step progression info for a student in an assignment',
  })
  @ApiParam({
    name: 'assignmentId',
    description: 'The ID of the assignment',
    type: Number,
  })
  @ApiResponse({
    status: 200,
    description: 'Step progression information.',
    type: StepProgressInfoDto,
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized. Authentication is required.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 403,
    description: 'Forbidden. User does not have access to this assignment.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Not Found. The specified assignment does not exist.',
    type: ErrorResponseDto,
  })
  getProgress(
    @Param('assignmentId', ParseIntPipe) assignmentId: number,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.stepsService.getStepProgress(user, assignmentId);
  }

  @Post(':id/complete')
  @CourseRoles(CourseMembershipRole.STUDENT)
  @ApiOperation({
    summary: 'Mark a step that does not require submission as complete',
  })
  @ApiParam({ name: 'id', description: 'The ID of the step', type: Number })
  @ApiResponse({
    status: 200,
    description: 'The step has been successfully marked as complete.',
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized. Authentication is required.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 403,
    description: 'Forbidden. Only enrolled students can complete steps.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Not Found. The specified step does not exist.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 409,
    description:
      'Conflict. Step requires submission, previous steps are not complete, or the assignment is closed.',
    type: ErrorResponseDto,
  })
  complete(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.stepsService.completeStep(id, user);
  }
}
