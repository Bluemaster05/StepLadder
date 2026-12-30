import {
  Body,
  Controller,
  Get,
  HttpCode,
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
import { readCookie } from '../common/functions/readCookie';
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
import { AccountService } from './account.service';
import { SignUpDomainsService } from '../sign-up/sign-up-domains.service';
import { AuthLimitsService } from './auth-limits.service';
import {
  KNOWN_BROWSER_COOKIE,
  KNOWN_BROWSER_TTL_MS,
  knownBrowserCode,
} from './knownBrowser';
import {
  ChangeEmailDto,
  ChangePasswordDto,
  EmailTokenDto,
  ForgotPasswordDto,
  MessageResponseDto,
  ResetPasswordDto,
} from './dto/account-email.dto';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly usersService: UsersService,
    private readonly refreshTokensService: RefreshTokensService,
    private readonly accountService: AccountService,
    private readonly limits: AuthLimitsService,
    private readonly signUpDomains: SignUpDomainsService,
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
  @ApiResponse({
    status: 429,
    description: 'Too Many Requests. Too many accounts from this address.',
    type: ErrorResponseDto,
  })
  async registerStudent(@Body() registerDto: RegisterDto, @Req() req: Request) {
    this.limits.registration(req.ip);
    await this.signUpDomains.assertAllowed(registerDto.email);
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
  @ApiResponse({
    status: 429,
    description: 'Too Many Requests. Too many wrong passwords.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 403,
    description:
      'Forbidden. In production, the email has to be verified first; a link was sent.',
    type: ErrorResponseDto,
  })
  async login(
    @Body() loginDto: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const user = await this.limits.signIn(
      { ip: req.ip, browser: readCookie(req, KNOWN_BROWSER_COOKIE) },
      loginDto.email,
      () => this.authService.validateUser(loginDto.email, loginDto.password),
    );
    await this.accountService.requireVerifiedEmail(user);
    await this.usersService.claimCourseInvites(user);
    const token = this.authService.login(user);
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
    // Stays after signing out: only sign-in limits look at it
    res.cookie(KNOWN_BROWSER_COOKIE, knownBrowserCode(user.email), {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      maxAge: KNOWN_BROWSER_TTL_MS,
      path: '/api/auth/login',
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
    const rawRefreshToken = readCookie(req, 'refresh_token');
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
    const refreshToken = readCookie(req, 'refresh_token');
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

  @Post('verify-email/resend')
  @HttpCode(200)
  @ApiCookieAuth('access_token')
  @ApiOperation({
    summary: 'Email the current user a new link to verify their email',
  })
  @ApiResponse({ status: 200, type: MessageResponseDto })
  @ApiResponse({
    status: 409,
    description: 'Conflict. The email is already verified.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 429,
    description:
      'Too Many Requests. A link was sent in the last minute, or five in the last hour.',
    type: ErrorResponseDto,
  })
  async resendVerification(
    @CurrentUser() user: JwtPayload,
  ): Promise<MessageResponseDto> {
    await this.accountService.resendVerification(user.id);
    return { message: 'We sent a new link. Check your email.' };
  }

  @Public()
  @Post('verify-email')
  @HttpCode(200)
  @ApiOperation({ summary: 'Verify an email with the token from its link' })
  @ApiResponse({ status: 200, type: MessageResponseDto })
  @ApiResponse({
    status: 400,
    description: 'Bad Request. The link is invalid, used or expired.',
    type: ErrorResponseDto,
  })
  async verifyEmail(@Body() dto: EmailTokenDto): Promise<MessageResponseDto> {
    await this.accountService.verifyEmail(dto.token);
    return { message: 'Your email is verified.' };
  }

  @Public()
  @Post('forgot-password')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Email a password reset link, if an account has this email',
    description:
      'Always answers the same way, so it cannot be used to find out who has an account.',
  })
  @ApiResponse({ status: 200, type: MessageResponseDto })
  @ApiResponse({
    status: 429,
    description: 'Too Many Requests. Too many links asked for.',
    type: ErrorResponseDto,
  })
  async forgotPassword(
    @Body() dto: ForgotPasswordDto,
    @Req() req: Request,
  ): Promise<MessageResponseDto> {
    this.limits.resetEmail(req.ip);
    await this.accountService.requestPasswordReset(dto.email);
    return {
      message:
        'If an account has that email, we sent it a link to reset the password.',
    };
  }

  @Public()
  @Post('reset-password')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Set a new password with the token from a reset or welcome email. Signs out every session.',
  })
  @ApiResponse({ status: 200, type: MessageResponseDto })
  @ApiResponse({
    status: 400,
    description: 'Bad Request. The link is invalid, used or expired.',
    type: ErrorResponseDto,
  })
  async resetPassword(
    @Body() dto: ResetPasswordDto,
  ): Promise<MessageResponseDto> {
    await this.accountService.resetPassword(dto.token, dto.password);
    return { message: 'Your password is set. Sign in with it.' };
  }

  @Post('change-password')
  @HttpCode(200)
  @ApiCookieAuth('access_token')
  @ApiOperation({
    summary:
      "Change the current user's password. Signs out every session but this one.",
  })
  @ApiResponse({ status: 200, type: MessageResponseDto })
  @ApiResponse({
    status: 400,
    description:
      'Bad Request. The current password is wrong, or the new one is not 8 to 128 characters or is too common.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 429,
    description: 'Too Many Requests. Too many wrong passwords.',
    type: ErrorResponseDto,
  })
  async changePassword(
    @CurrentUser() user: JwtPayload,
    @Body() dto: ChangePasswordDto,
    @Req() req: Request,
  ): Promise<MessageResponseDto> {
    await this.limits.ownPassword(user.id, () =>
      this.accountService.changePassword(
        user,
        dto.currentPassword,
        dto.password,
        readCookie(req, 'refresh_token'),
      ),
    );
    return {
      message:
        'Your password has been changed. All other sessions have been signed out.',
    };
  }

  @Post('email-change')
  @HttpCode(200)
  @ApiCookieAuth('access_token')
  @ApiOperation({
    summary:
      "Start changing the current user's email: the new address is sent a link to confirm",
  })
  @ApiResponse({ status: 200, type: MessageResponseDto })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized, or the password is wrong.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 409,
    description:
      'Conflict. Another account has this email, or it is already yours.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 429,
    description:
      'Too Many Requests. A link was sent in the last minute, or there were too many tries.',
    type: ErrorResponseDto,
  })
  async requestEmailChange(
    @CurrentUser() user: JwtPayload,
    @Body() dto: ChangeEmailDto,
  ): Promise<MessageResponseDto> {
    await this.limits.ownPassword(user.id, () =>
      this.accountService.requestEmailChange(
        user.id,
        dto.newEmail,
        dto.password,
      ),
    );
    return {
      message: `We sent a link to ${dto.newEmail.trim()}. Your email changes once you open it.`,
    };
  }

  @Public()
  @Post('email-change/confirm')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Finish an email change with the token from its link',
  })
  @ApiResponse({ status: 200, type: MessageResponseDto })
  @ApiResponse({
    status: 400,
    description: 'Bad Request. The link is invalid, used or expired.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 409,
    description: 'Conflict. Another account took this email meanwhile.',
    type: ErrorResponseDto,
  })
  async confirmEmailChange(
    @Body() dto: EmailTokenDto,
  ): Promise<MessageResponseDto> {
    const user = await this.accountService.confirmEmailChange(dto.token);
    return { message: `Your email is now ${user.email}.` };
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
