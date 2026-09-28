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
  Query,
} from '@nestjs/common';
import { StepsService } from './steps.service';
import { CreateStepDto } from './dto/create-step.dto';
import { UpdateStepDto } from './dto/update-step.dto';
import { Roles } from '../auth/roles.decorator';
import { Role } from '../users/enums/role.enum';
import { CourseRoles } from '../auth/course-roles.decorator';
import { CourseMembershipRole } from '../courses/enums/course-membership-role.enum';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { GradingFilesPipe } from './pipes/grading-files.pipe';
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
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage() }))
  create(
    @Body() createStepDto: CreateStepDto,
    @CurrentUser() user: JwtPayload,
    @UploadedFile(new GradingFilesPipe()) file?: Express.Multer.File,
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
    return this.stepsService.findOne(id, user);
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
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage() }))
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() updateStepDto: UpdateStepDto,
    @CurrentUser() user: JwtPayload,
    @UploadedFile(new GradingFilesPipe()) file?: Express.Multer.File,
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
      'Conflict. Step requires submission or previous steps are not complete.',
    type: ErrorResponseDto,
  })
  complete(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.stepsService.completeStep(id, user);
  }
}
