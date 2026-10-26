import {
  Body,
  Controller,
  Get,
  Patch,
  Post,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import { AuthService } from './auth.service';
import { UsersService } from '../users/users.service';
import { RefreshTokensService } from './refresh-tokens.service';
import { type Request, type Response } from 'express';
import {
  ApiBody,
  ApiOperation,
  ApiResponse,
  ApiCookieAuth,
} from '@nestjs/swagger';
import { ErrorResponseDto } from '../common/dto/error-response.dto';
import { UserResponseDto } from '../users/dto/user-response.dto';
import { Public } from '../common/decorators/public.decorator';
import { CurrentUser } from '../common/decorators/currentUser.decorator';
import { from } from 'rxjs';
import { RegisterDto } from './dto/register.dto';
import { UserNameDto } from '../users/dto/user-name.dto';
import { LoginDto } from './dto/login.dto';
import { LoginResponseDto } from './dto/login-response.dto';
import { LogoutResponseDto } from './dto/logout-response.dto';
import { RefreshResponseDto } from './dto/refresh-response.dto';
import { CSRFTokenResponseDto } from './dto/csrf-token-response.dto';
import { generateCsrfToken } from '../csrf.config';
import { Role } from '../users/enums/role.enum';
import { type JwtPayload } from '../common/types/JwtPayload.interface';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly usersService: UsersService,
    private readonly refreshTokensService: RefreshTokensService,
  ) {}

  @Public()
  @Post('register')
  @ApiOperation({ summary: 'Register a new user' })
  @ApiBody({
    type: RegisterDto,
    description: 'The data required to register a new user',
  })
  @ApiResponse({
    status: 201,
    description: 'The user that has been successfully registered.',
    type: UserResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: 'Bad Request',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 409,
    description:
      'Conflict. A user with the provided email or username already exists.',
    type: ErrorResponseDto,
  })
  async registerStudent(@Body() registerDto: RegisterDto) {
    const user = await this.usersService.create({
      ...registerDto,
      roles: [Role.STUDENT],
    });
    return user;
  }

  @Public()
  @Post('login')
  @ApiOperation({ summary: 'Login a user' })
  @ApiBody({ type: LoginDto, description: 'The data required to login a user' })
  @ApiResponse({
    status: 201,
    description: 'A message indicating the result of the login attempt.',
    type: LoginResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: 'Bad Request',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized',
    type: ErrorResponseDto,
  })
  async login(
    @Body() loginDto: LoginDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const user = await this.authService.validateUser(
      loginDto.email,
      loginDto.password,
    );
    await this.usersService.claimCourseInvites(user);
    const token = await this.authService.login(user);
    const refreshToken = await this.authService.createRefreshToken(user);

    res.cookie('access_token', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      maxAge: 30 * 60 * 1000,
      path: '/',
    });
    res.cookie('refresh_token', refreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      maxAge: this.refreshTokensService.getRefreshTokenTtlMs(),
      path: '/',
    });
    return { message: 'Login successful' };
  }

  @Public()
  @Post('refresh')
  @ApiCookieAuth('refresh_token')
  @ApiOperation({ summary: 'Refresh access token using refresh token cookie' })
  @ApiResponse({
    status: 200,
    description: 'A message indicating the result of the refresh attempt.',
    type: RefreshResponseDto,
  })
  @ApiResponse({
    status: 401,
    description:
      'Unauthorized. The refresh token is invalid, expired, or missing.',
    type: ErrorResponseDto,
  })
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const rawRefreshToken = req.cookies?.['refresh_token'];
    if (!rawRefreshToken) {
      throw new UnauthorizedException('No refresh token provided');
    }

    try {
      const { accessToken, refreshToken: newRefreshToken } =
        await this.authService.refresh(rawRefreshToken);

      res.cookie('access_token', accessToken, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'strict',
        maxAge: 30 * 60 * 1000,
        path: '/',
      });
      res.cookie('refresh_token', newRefreshToken, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'strict',
        maxAge: this.refreshTokensService.getRefreshTokenTtlMs(),
        path: '/',
      });

      return { message: 'Token refreshed' };
    } catch (error) {
      res.clearCookie('access_token', {
        path: '/',
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'strict',
      });
      res.clearCookie('refresh_token', {
        path: '/',
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'strict',
      });
      throw error;
    }
  }

  @Post('logout')
  @ApiCookieAuth('access_token')
  @ApiOperation({ summary: 'Logout the current user' })
  @ApiResponse({
    status: 201,
    description: 'A message indicating the result of the logout attempt.',
    type: LogoutResponseDto,
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized',
    type: ErrorResponseDto,
  })
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const refreshToken = req.cookies?.['refresh_token'];
    if (refreshToken) {
      await this.authService.revokeRefreshToken(refreshToken);
    }

    res.clearCookie('access_token', {
      path: '/',
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
    });
    res.clearCookie('refresh_token', {
      path: '/',
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
    });
    return { message: 'Logged out' };
  }

  @Get('profile')
  @ApiCookieAuth('access_token')
  @ApiOperation({ summary: 'Get the profile of the current user' })
  @ApiResponse({
    status: 200,
    description: 'The profile of the current user.',
    type: UserResponseDto,
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 404,
    description:
      'User not found. User removed in some way and id still in request token',
    type: ErrorResponseDto,
  })
  // Read from the database rather than the token, so a change since the token was
  // issued (a new email, say) shows straight away
  async getProfile(@CurrentUser() user: JwtPayload) {
    return await this.usersService.findOne(user.id);
  }

  @Patch('profile')
  @ApiCookieAuth('access_token')
  @ApiOperation({ summary: "Change the current user's name" })
  @ApiResponse({
    status: 200,
    description: 'The updated profile of the current user.',
    type: UserResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: 'Bad Request. A name is empty or longer than 100 characters.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 404,
    description:
      'User not found. User removed in some way and id still in request token',
    type: ErrorResponseDto,
  })
  async updateProfile(
    @CurrentUser() user: JwtPayload,
    @Body() userNameDto: UserNameDto,
  ) {
    return await this.usersService.updateName(user.id, userNameDto);
  }

  @Public()
  @Get('csrf-token')
  @ApiOperation({ summary: 'Get a CSRF token' })
  @ApiResponse({
    status: 200,
    description: 'The generated CSRF token.',
    type: CSRFTokenResponseDto,
  })
  getCsrfToken(@Res({ passthrough: true }) res: Response, @Req() req: Request) {
    const token = generateCsrfToken(req, res);
    return { token };
  }
}
