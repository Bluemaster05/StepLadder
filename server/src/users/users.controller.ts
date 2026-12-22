import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Delete,
  Patch,
  ParseIntPipe,
  Query,
  Req,
} from '@nestjs/common';
import { type Request } from 'express';
import { UsersService } from './users.service';
import { CreateTeacherDto } from './dto/create-teacher.dto';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserRolesDto } from './dto/update-user-roles.dto';
import { UpdateUserEmailDto } from './dto/update-user-email.dto';
import { UserNameDto } from './dto/user-name.dto';
import { UpdateUserPasswordDto } from './dto/update-user-password.dto';
import { UserListResponseDto, UsersQueryDto } from './dto/user-list.dto';
import { ApiOperation, ApiParam, ApiResponse } from '@nestjs/swagger';
import { UserResponseDto } from './dto/user-response.dto';
import { RoleOptionDto } from './dto/role-option.dto';
import { Roles } from '../auth/roles.decorator';
import { Role } from './enums/role.enum';
import { ErrorResponseDto } from '../common/dto/error-response.dto';
import { CurrentUser } from '../common/decorators/currentUser.decorator';
import { type JwtPayload } from '../common/types/JwtPayload.interface';

@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Post()
  @Roles(Role.PLATFORM_ADMIN)
  @ApiOperation({ summary: 'Create a user with the given account roles' })
  @ApiResponse({
    status: 201,
    description: 'User created successfully',
    type: UserResponseDto,
  })
  @ApiResponse({
    status: 400,
    description:
      'Bad Request. Invalid input, or roles other than one role or TEACHER and PLATFORM_ADMIN together.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 403,
    description: 'Forbidden. Only platform admins can create users.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 409,
    description: 'Conflict. User with this email already exists.',
    type: ErrorResponseDto,
  })
  async create(
    @Body() createUserDto: CreateUserDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return await this.usersService.create(createUserDto, { createdBy: user });
  }

  @Post('teacher')
  @Roles(Role.PLATFORM_ADMIN)
  @ApiOperation({ summary: 'Create a new teacher' })
  @ApiResponse({
    status: 201,
    description: 'Teacher created successfully',
    type: UserResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: 'Bad Request. Invalid input data.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 403,
    description: 'Forbidden. Only platform admins can create teachers.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 409,
    description: 'Conflict. User with this email already exists.',
    type: ErrorResponseDto,
  })
  async createTeacher(
    @Body() createTeacherDto: CreateTeacherDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return await this.usersService.createTeacher(createTeacherDto, user);
  }

  @Get()
  // Teachers look up students to enroll; platform admins manage accounts
  @Roles(Role.TEACHER, Role.PLATFORM_ADMIN)
  @ApiOperation({ summary: 'Get all users' })
  @ApiResponse({
    status: 200,
    description: 'List of users',
    type: [UserResponseDto],
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized. Authentication is required to view users.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 403,
    description: 'Forbidden. Only teachers and platform admins can view users.',
    type: ErrorResponseDto,
  })
  async findAll() {
    return await this.usersService.findAll();
  }

  // Declared before :id so "search" isn't read as an id
  @Get('search')
  @Roles(Role.PLATFORM_ADMIN)
  @ApiOperation({
    summary: 'Search users a page at a time, with counts per role',
  })
  @ApiResponse({
    status: 200,
    description: 'One page of users in name order',
    type: UserListResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: 'Bad Request. Invalid query.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 403,
    description: 'Forbidden. Only platform admins can search users.',
    type: ErrorResponseDto,
  })
  async search(@Query() query: UsersQueryDto) {
    return await this.usersService.findPage(query);
  }

  @Get(':id')
  @Roles(Role.TEACHER, Role.PLATFORM_ADMIN)
  @ApiOperation({ summary: 'Get a user by ID' })
  @ApiParam({
    name: 'id',
    description: 'The ID of the user to retrieve',
    type: Number,
  })
  @ApiResponse({ status: 200, description: 'The user', type: UserResponseDto })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized. Authentication is required to view a user.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 403,
    description:
      'Forbidden. Only teachers and platform admins can view a user.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Not Found. The specified user does not exist.',
    type: ErrorResponseDto,
  })
  async findOne(@Param('id', ParseIntPipe) id: number) {
    return await this.usersService.findOne(id);
  }

  @Get(':id/role-options')
  @Roles(Role.PLATFORM_ADMIN)
  @ApiOperation({
    summary:
      'List the role sets a user could be given, and why any would be refused now',
  })
  @ApiParam({
    name: 'id',
    description: 'The ID of the user',
    type: Number,
  })
  @ApiResponse({
    status: 200,
    description:
      'Every allowed role set, with a conflict message for each one PATCH /users/:id/roles would refuse with 409',
    type: RoleOptionDto,
    isArray: true,
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 403,
    description: 'Forbidden. Only platform admins can change roles.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Not Found. The specified user does not exist.',
    type: ErrorResponseDto,
  })
  async findRoleOptions(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() currentUser: JwtPayload,
  ) {
    return await this.usersService.findRoleOptions(id, currentUser);
  }

  @Patch(':id/roles')
  @Roles(Role.PLATFORM_ADMIN)
  @ApiOperation({ summary: "Set a user's account roles" })
  @ApiParam({
    name: 'id',
    description: 'The ID of the user to update',
    type: Number,
  })
  @ApiResponse({
    status: 200,
    description: 'The updated user',
    type: UserResponseDto,
  })
  @ApiResponse({
    status: 400,
    description:
      'Bad Request. The roles must be one role, or TEACHER and PLATFORM_ADMIN together.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 403,
    description: 'Forbidden. Only platform admins can change roles.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Not Found. The specified user does not exist.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 409,
    description:
      'Conflict. Admins cannot remove their own admin role, and a user in courses cannot stop or start being a student.',
    type: ErrorResponseDto,
  })
  async updateRoles(
    @Param('id', ParseIntPipe) id: number,
    @Body() updateUserRolesDto: UpdateUserRolesDto,
    @CurrentUser() currentUser: JwtPayload,
  ) {
    return await this.usersService.updateRoles(
      id,
      updateUserRolesDto.roles,
      currentUser,
    );
  }

  @Patch(':id/name')
  @Roles(Role.PLATFORM_ADMIN)
  @ApiOperation({ summary: "Change a user's name" })
  @ApiParam({
    name: 'id',
    description: 'The ID of the user to update',
    type: Number,
  })
  @ApiResponse({
    status: 200,
    description: 'The updated user',
    type: UserResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: 'Bad Request. A name is empty or longer than 100 characters.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 403,
    description: 'Forbidden. Only platform admins can change names.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Not Found. The specified user does not exist.',
    type: ErrorResponseDto,
  })
  async updateName(
    @Param('id', ParseIntPipe) id: number,
    @Body() userNameDto: UserNameDto,
  ) {
    return await this.usersService.updateName(id, userNameDto);
  }

  @Patch(':id/email')
  @Roles(Role.PLATFORM_ADMIN)
  @ApiOperation({ summary: "Change a user's email" })
  @ApiParam({
    name: 'id',
    description: 'The ID of the user to update',
    type: Number,
  })
  @ApiResponse({
    status: 200,
    description: 'The updated user',
    type: UserResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: 'Bad Request. Invalid email.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 403,
    description: 'Forbidden. Only platform admins can change emails.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Not Found. The specified user does not exist.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 409,
    description: 'Conflict. Another user already has this email.',
    type: ErrorResponseDto,
  })
  async updateEmail(
    @Param('id', ParseIntPipe) id: number,
    @Body() updateUserEmailDto: UpdateUserEmailDto,
  ) {
    return await this.usersService.updateEmail(id, updateUserEmailDto.email);
  }

  @Patch(':id/password')
  @Roles(Role.PLATFORM_ADMIN)
  @ApiOperation({
    summary: "Set a user's password and sign them out of their sessions",
  })
  @ApiParam({
    name: 'id',
    description: 'The ID of the user to update',
    type: Number,
  })
  @ApiResponse({
    status: 200,
    description: 'The updated user',
    type: UserResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: 'Bad Request. The password is shorter than 6 characters.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 403,
    description: 'Forbidden. Only platform admins can change passwords.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Not Found. The specified user does not exist.',
    type: ErrorResponseDto,
  })
  async updatePassword(
    @Param('id', ParseIntPipe) id: number,
    @Body() updateUserPasswordDto: UpdateUserPasswordDto,
    @CurrentUser() currentUser: JwtPayload,
    @Req() req: Request,
  ) {
    const refreshToken: unknown = req.cookies?.['refresh_token'];
    return await this.usersService.updatePassword(
      id,
      updateUserPasswordDto.password,
      currentUser,
      typeof refreshToken === 'string' ? refreshToken : undefined,
    );
  }

  @Delete(':id')
  @Roles(Role.PLATFORM_ADMIN)
  @ApiOperation({ summary: 'Delete a user' })
  @ApiParam({
    name: 'id',
    description: 'The ID of the user to delete',
    type: Number,
  })
  @ApiResponse({
    status: 200,
    description: 'The user was deleted',
    type: UserResponseDto,
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized. Authentication is required to delete a user.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 403,
    description: 'Forbidden. Only platform admins can delete users.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Not Found. The specified user does not exist.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 409,
    description:
      'Conflict. Admins cannot delete their own account, or the user still has data that blocks deletion.',
    type: ErrorResponseDto,
  })
  async remove(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() currentUser: JwtPayload,
  ) {
    return await this.usersService.remove(id, currentUser);
  }
}
