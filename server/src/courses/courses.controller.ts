import {
  Controller,
  Get,
  Post,
  Put,
  Body,
  Patch,
  Param,
  Delete,
  ParseIntPipe,
  ParseBoolPipe,
  Query,
  HttpCode,
} from '@nestjs/common';
import { CoursesService } from './courses.service';
import { CreateCourseDto } from './dto/create-course.dto';
import { UpdateCourseDto } from './dto/update-course.dto';
import { Roles } from '../auth/roles.decorator';
import { Role } from '../users/enums/role.enum';
import { CourseRoles } from '../auth/course-roles.decorator';
import { CourseMembershipRole } from './enums/course-membership-role.enum';
import { CreateCourseMemberDto } from './dto/create-course-member.dto';
import { UpdateCourseMemberDto } from './dto/update-course-member.dto';
import {
  ApiBody,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
} from '@nestjs/swagger';
import { CourseResponseDto } from './dto/course-response.dto';
import { CurrentUser } from '../common/decorators/currentUser.decorator';
import { type JwtPayload } from '../common/types/JwtPayload.interface';
import { PlatformCourseTotalsDto } from './dto/platform-course-totals.dto';
import { MembershipResponseDto } from './dto/membership-response.dto';
import { CourseMemberCountsDto } from './dto/course-member-counts.dto';
import { CourseMuteDto } from './dto/course-mute.dto';
import { ErrorResponseDto } from '../common/dto/error-response.dto';
import { CreateCourseInvitesDto } from './dto/create-course-invites.dto';
import { CourseInviteResponseDto } from './dto/course-invite-response.dto';
import { CourseInviteResultDto } from './dto/course-invite-result.dto';
import {
  ArchivedCourseCountDto,
  StudentCandidatesDto,
  StudentCandidatesQueryDto,
} from './dto/student-candidates.dto';

@Controller('courses')
export class CoursesController {
  constructor(private readonly coursesService: CoursesService) {}

  @Post()
  @Roles(Role.TEACHER)
  @ApiOperation({ summary: 'Create a new course' })
  @ApiBody({
    description: 'The data for creating a new course',
    type: CreateCourseDto,
  })
  @ApiResponse({
    status: 201,
    description: 'The course has been successfully created.',
    type: CourseResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: 'Bad Request. Invalid data provided for creating a course.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized. Authentication is required to create a course.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 403,
    description: 'Forbidden. Only teachers can create courses.',
    type: ErrorResponseDto,
  })
  async create(
    @Body() createCourseDto: CreateCourseDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return await this.coursesService.create(createCourseDto, user);
  }

  @Get()
  @ApiOperation({ summary: 'Get all courses, most recently opened first' })
  @ApiQuery({
    name: 'archived',
    required: false,
    type: Boolean,
    description:
      'true lists only archived courses; otherwise archived courses are left out',
  })
  @ApiResponse({
    status: 200,
    description: 'List of all courses',
    type: [CourseResponseDto],
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized. Authentication is required to view courses.',
    type: ErrorResponseDto,
  })
  async findAll(
    @CurrentUser() user: JwtPayload,
    @Query('archived', new ParseBoolPipe({ optional: true }))
    archived?: boolean,
  ) {
    return await this.coursesService.findAll(user, archived ?? false);
  }

  @Get('archived/count')
  @ApiOperation({ summary: 'How many archived courses the user has' })
  @ApiResponse({ status: 200, type: ArchivedCourseCountDto })
  async archivedCount(
    @CurrentUser() user: JwtPayload,
  ): Promise<ArchivedCourseCountDto> {
    return { count: await this.coursesService.countArchived(user) };
  }

  @Get('platform-totals')
  @Roles(Role.PLATFORM_ADMIN)
  @ApiOperation({
    summary: 'Course, assignment and enrollment counts across the platform',
  })
  @ApiResponse({ status: 200, type: PlatformCourseTotalsDto })
  @ApiResponse({
    status: 403,
    description: 'Forbidden. Only platform admins can see platform totals.',
    type: ErrorResponseDto,
  })
  async platformTotals(): Promise<PlatformCourseTotalsDto> {
    return await this.coursesService.getPlatformTotals();
  }

  @Get(':id/student-candidates')
  @Roles(Role.TEACHER)
  @ApiOperation({
    summary: 'Search students who are not in the course yet, to enroll them',
  })
  @ApiParam({ name: 'id', description: 'The ID of the course', type: Number })
  @ApiResponse({ status: 200, type: StudentCandidatesDto })
  @ApiResponse({
    status: 400,
    description: 'Bad Request. The search is too short.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Not Found. The specified course does not exist.',
    type: ErrorResponseDto,
  })
  async studentCandidates(
    @Param('id', ParseIntPipe) id: number,
    @Query() query: StudentCandidatesQueryDto,
    @CurrentUser() user: JwtPayload,
  ): Promise<StudentCandidatesDto> {
    return await this.coursesService.findStudentCandidates(
      id,
      query.search,
      user,
    );
  }

  @CourseRoles(CourseMembershipRole.TEACHING_ASSISTANT)
  @Get(':id/member')
  @ApiOperation({ summary: 'Get all members of a course' })
  @ApiParam({ name: 'id', description: 'The ID of the course', type: Number })
  @ApiResponse({
    status: 200,
    description: 'List of all members in the course',
    type: [MembershipResponseDto],
  })
  @ApiResponse({
    status: 401,
    description:
      'Unauthorized. Authentication is required to view course members.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 403,
    description:
      'Forbidden. Only teachers and teaching assistants of this course can view course members.',
    type: ErrorResponseDto,
  })
  async findAllMembers(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: JwtPayload,
  ) {
    return await this.coursesService.findAllMembers(id, user);
  }

  @Get(':id/member/count')
  @ApiOperation({ summary: 'How many students and TAs a course has' })
  @ApiParam({ name: 'id', description: 'The ID of the course', type: Number })
  @ApiResponse({ status: 200, type: CourseMemberCountsDto })
  @ApiResponse({
    status: 403,
    description:
      'Forbidden. Only teachers and teaching assistants of this course can count its members.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Not Found. The specified course does not exist.',
    type: ErrorResponseDto,
  })
  async countMembers(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: JwtPayload,
  ): Promise<CourseMemberCountsDto> {
    return await this.coursesService.countMembers(id, user);
  }

  @Post(':id/member')
  @Roles(Role.TEACHER)
  @ApiOperation({ summary: 'Add a member to a course' })
  @ApiParam({ name: 'id', description: 'The ID of the course', type: Number })
  @ApiBody({
    description: 'The data for adding a member to the course',
    type: CreateCourseMemberDto,
  })
  @ApiResponse({
    status: 201,
    description: 'The member has been successfully added to the course.',
    type: MembershipResponseDto,
  })
  @ApiResponse({
    status: 401,
    description:
      'Unauthorized. Authentication is required to add a member to the course.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 403,
    description: 'Forbidden. Only teachers can add members to the course.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Not Found. The specified course does not exist.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 409,
    description: 'Conflict. The user is already a member of the course.',
    type: ErrorResponseDto,
  })
  async addMember(
    @Param('id', ParseIntPipe) id: number,
    @Body() createCourseMember: CreateCourseMemberDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return await this.coursesService.addMember(id, createCourseMember, user);
  }

  @CourseRoles(CourseMembershipRole.TEACHING_ASSISTANT)
  @Get(':id/invites')
  @ApiOperation({
    summary: 'Get the emails invited to a course that have not signed up yet',
  })
  @ApiParam({ name: 'id', description: 'The ID of the course', type: Number })
  @ApiResponse({
    status: 200,
    description: 'Pending invites, by email',
    type: [CourseInviteResponseDto],
  })
  @ApiResponse({
    status: 401,
    description:
      'Unauthorized. Authentication is required to view course invites.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 403,
    description:
      'Forbidden. Only teachers and teaching assistants of this course can view invites.',
    type: ErrorResponseDto,
  })
  async findAllInvites(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: JwtPayload,
  ) {
    return await this.coursesService.findAllInvites(id, user);
  }

  @Post(':id/invites')
  @Roles(Role.TEACHER)
  @ApiOperation({
    summary: 'Invite students by email, to join when they sign up',
  })
  @ApiParam({ name: 'id', description: 'The ID of the course', type: Number })
  @ApiBody({
    description: 'The emails to invite',
    type: CreateCourseInvitesDto,
  })
  @ApiResponse({
    status: 201,
    description:
      'What happened to each email. Emails that already have an account are not invited.',
    type: [CourseInviteResultDto],
  })
  @ApiResponse({
    status: 400,
    description: 'Bad Request. The list is empty or too long.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 403,
    description: 'Forbidden. Only teachers can invite students.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Not Found. The specified course does not exist.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 409,
    description:
      'Conflict. Another request invited some of the same emails at the same time.',
    type: ErrorResponseDto,
  })
  async inviteByEmail(
    @Param('id', ParseIntPipe) id: number,
    @Body() createCourseInvites: CreateCourseInvitesDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return await this.coursesService.inviteByEmail(
      id,
      createCourseInvites.emails,
      user,
    );
  }

  @Delete('invites/:inviteId')
  @Roles(Role.TEACHER)
  @ApiOperation({ summary: 'Cancel a course invite' })
  @ApiParam({
    name: 'inviteId',
    description: 'The ID of the invite',
    type: Number,
  })
  @ApiResponse({
    status: 200,
    description: 'The invite has been cancelled.',
    type: CourseInviteResponseDto,
  })
  @ApiResponse({
    status: 403,
    description: 'Forbidden. Only teachers can cancel invites.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Not Found. The specified invite does not exist.',
    type: ErrorResponseDto,
  })
  async removeInvite(
    @Param('inviteId', ParseIntPipe) inviteId: number,
    @CurrentUser() user: JwtPayload,
  ) {
    return await this.coursesService.removeInvite(inviteId, user);
  }

  @Patch('member/:memberId')
  @Roles(Role.TEACHER)
  @ApiOperation({ summary: 'Update a member in a course' })
  @ApiParam({
    name: 'memberId',
    description: 'The ID of the course membership',
    type: Number,
  })
  @ApiBody({
    description: 'The data for updating a member in the course',
    type: UpdateCourseMemberDto,
  })
  @ApiResponse({
    status: 200,
    description: 'The member has been successfully updated in the course.',
    type: MembershipResponseDto,
  })
  @ApiResponse({
    status: 401,
    description:
      'Unauthorized. Authentication is required to update a member in the course.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 403,
    description: 'Forbidden. Only teachers can update members in the course.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Not Found. The specified member does not exist.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 409,
    description: 'Conflict. The specified member is already in the course.',
    type: ErrorResponseDto,
  })
  async updateMember(
    @Param('memberId', ParseIntPipe) memberId: number,
    @Body() updateCourseMember: UpdateCourseMemberDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return await this.coursesService.updateMember(
      memberId,
      updateCourseMember.role,
      user,
    );
  }

  @Delete('member/:memberId')
  @Roles(Role.TEACHER)
  @ApiOperation({ summary: 'Remove a member from a course' })
  @ApiParam({
    name: 'memberId',
    description: 'The ID of the course membership',
    type: Number,
  })
  @ApiResponse({
    status: 200,
    description: 'The member has been successfully removed from the course.',
    type: MembershipResponseDto,
  })
  @ApiResponse({
    status: 401,
    description:
      'Unauthorized. Authentication is required to remove a member from the course.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 403,
    description: 'Forbidden. Only teachers can remove members from the course.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Not Found. The specified member does not exist.',
    type: ErrorResponseDto,
  })
  async removeMember(
    @Param('memberId', ParseIntPipe) memberId: number,
    @CurrentUser() user: JwtPayload,
  ) {
    return await this.coursesService.removeMember(memberId, user);
  }

  @Roles(Role.TEACHER)
  @Get('member/:membershipId')
  @ApiOperation({ summary: 'Get a member of a course by membership ID' })
  @ApiParam({
    name: 'membershipId',
    description: 'The ID of the course membership',
    type: Number,
  })
  @ApiResponse({
    status: 200,
    description: 'The member of the course',
    type: MembershipResponseDto,
  })
  @ApiResponse({
    status: 401,
    description:
      'Unauthorized. Authentication is required to view a course member.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 403,
    description: 'Forbidden. Only teachers can view course members.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Not Found. The specified member does not exist.',
    type: ErrorResponseDto,
  })
  async findOneMember(
    @Param('membershipId', ParseIntPipe) membershipId: number,
    @CurrentUser() user: JwtPayload,
  ) {
    return await this.coursesService.findOneMember(membershipId, user);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a course by ID' })
  @ApiParam({ name: 'id', description: 'The ID of the course', type: Number })
  @ApiResponse({
    status: 200,
    description: 'The requested course',
    type: CourseResponseDto,
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized. Authentication is required to view a course.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 403,
    description: 'Forbidden. Only teachers can view courses.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Not Found. The specified course does not exist.',
    type: ErrorResponseDto,
  })
  async findOne(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: JwtPayload,
  ) {
    return await this.coursesService.findOne(id, user);
  }

  @Get(':id/mute')
  @ApiOperation({ summary: "Whether you muted a course's notifications" })
  @ApiResponse({ status: 200, type: CourseMuteDto })
  @ApiResponse({
    status: 404,
    description: 'Not Found',
    type: ErrorResponseDto,
  })
  async getMute(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: JwtPayload,
  ): Promise<CourseMuteDto> {
    return { muted: await this.coursesService.isMuted(id, user) };
  }

  @Put(':id/mute')
  @ApiOperation({
    summary: "Mute or unmute a course's notifications",
    description:
      'Only for you, in the app and by email. Grades, due date reminders and enrollment changes still come through.',
  })
  @ApiResponse({ status: 200, type: CourseMuteDto })
  @ApiResponse({
    status: 404,
    description: 'Not Found',
    type: ErrorResponseDto,
  })
  async setMute(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CourseMuteDto,
    @CurrentUser() user: JwtPayload,
  ): Promise<CourseMuteDto> {
    await this.coursesService.setMuted(id, dto.muted, user);
    return { muted: dto.muted };
  }

  @Post(':id/visit')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Record that you opened a course',
    description: 'Puts the course first in your course lists.',
  })
  @ApiParam({ name: 'id', description: 'The ID of the course', type: Number })
  @ApiResponse({ status: 204, description: 'The visit has been recorded.' })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized. Authentication is required.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Not Found. It is not one of your courses.',
    type: ErrorResponseDto,
  })
  async recordVisit(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: JwtPayload,
  ) {
    await this.coursesService.recordVisit(id, user);
  }

  @Patch(':id')
  @Roles(Role.TEACHER)
  @ApiOperation({ summary: 'Update a course by ID' })
  @ApiParam({ name: 'id', description: 'The ID of the course', type: Number })
  @ApiBody({
    description: 'The data for updating the course',
    type: UpdateCourseDto,
  })
  @ApiResponse({
    status: 200,
    description: 'The course has been successfully updated.',
    type: CourseResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: 'Bad Request. Invalid data provided for updating the course.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized. Authentication is required to update a course.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 403,
    description: 'Forbidden. Only teachers can update courses.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Not Found. The specified course does not exist.',
    type: ErrorResponseDto,
  })
  async update(
    @Param('id', ParseIntPipe) id: number,
    @Body() updateCourseDto: UpdateCourseDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return await this.coursesService.update(id, updateCourseDto, user);
  }

  @Post(':id/archive')
  @HttpCode(200)
  @Roles(Role.TEACHER)
  @ApiOperation({
    summary: 'Archive a course',
    description:
      'Hides the course from course lists for everyone in it. Its data is kept, and it can be unarchived.',
  })
  @ApiParam({ name: 'id', description: 'The ID of the course', type: Number })
  @ApiResponse({
    status: 200,
    description: 'The course has been archived.',
    type: CourseResponseDto,
  })
  @ApiResponse({
    status: 403,
    description: 'Forbidden. Only the teacher of the course can archive it.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Not Found. The specified course does not exist.',
    type: ErrorResponseDto,
  })
  async archive(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: JwtPayload,
  ) {
    return await this.coursesService.setArchived(id, true, user);
  }

  @Post(':id/unarchive')
  @HttpCode(200)
  @Roles(Role.TEACHER)
  @ApiOperation({
    summary: 'Unarchive a course',
    description: 'Puts an archived course back in course lists.',
  })
  @ApiParam({ name: 'id', description: 'The ID of the course', type: Number })
  @ApiResponse({
    status: 200,
    description: 'The course has been unarchived.',
    type: CourseResponseDto,
  })
  @ApiResponse({
    status: 403,
    description: 'Forbidden. Only the teacher of the course can unarchive it.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Not Found. The specified course does not exist.',
    type: ErrorResponseDto,
  })
  async unarchive(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: JwtPayload,
  ) {
    return await this.coursesService.setArchived(id, false, user);
  }

  @Delete(':id')
  @Roles(Role.TEACHER)
  @ApiOperation({ summary: 'Delete a course by ID' })
  @ApiParam({ name: 'id', description: 'The ID of the course', type: Number })
  @ApiResponse({
    status: 200,
    description: 'The course has been successfully deleted.',
    type: CourseResponseDto,
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized. Authentication is required to delete a course.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 403,
    description: 'Forbidden. Only teachers can delete courses.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Not Found. The specified course does not exist.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 409,
    description:
      'Conflict. The course cannot be deleted because it has enrolled members.',
    type: ErrorResponseDto,
  })
  async remove(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: JwtPayload,
  ) {
    return await this.coursesService.remove(id, user);
  }
}
