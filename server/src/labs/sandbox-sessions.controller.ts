import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
} from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Roles } from '../auth/roles.decorator';
import { Role } from '../users/enums/role.enum';
import { CurrentUser } from '../common/decorators/currentUser.decorator';
import { type JwtPayload } from '../common/types/JwtPayload.interface';
import { SandboxSessionsService } from './sandbox-sessions.service';
import {
  ActiveSandboxSessionDto,
  SandboxRunStartedDto,
  SandboxSessionDto,
  StartSandboxSessionDto,
} from './dto/sandbox-session.dto';

/**
 * Playground shells. Terminals connect over a WebSocket at
 * /api/sandbox-sessions/:sessionId/shell (SandboxShellProxy), not through here.
 */
@ApiTags('labs')
@Controller()
@Roles(Role.TEACHER)
export class SandboxSessionsController {
  constructor(private readonly sessions: SandboxSessionsService) {}

  @Get('labs/:id/session')
  @ApiOperation({
    summary:
      'My latest shell session on this lab, and whether shells are allowed',
  })
  @ApiResponse({ status: 200, type: ActiveSandboxSessionDto })
  active(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.sessions.active(id, user);
  }

  @Post('labs/:id/session')
  @ApiOperation({
    summary:
      "Open a shell session on one of the lab's samples; ends my other session",
  })
  @ApiResponse({ status: 201, type: SandboxSessionDto })
  start(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: StartSandboxSessionDto,
  ) {
    return this.sessions.start(id, user, dto.sampleId);
  }

  @Get('sandbox-sessions/:sessionId')
  @ApiResponse({ status: 200, type: SandboxSessionDto })
  status(
    @CurrentUser() user: JwtPayload,
    @Param('sessionId', ParseIntPipe) sessionId: number,
  ) {
    return this.sessions.status(sessionId, user);
  }

  @Post('sandbox-sessions/:sessionId/run-grader')
  @ApiOperation({
    summary:
      "Run the grader in the session's workspace as it is now; recorded as a lab run",
  })
  @ApiResponse({ status: 201, type: SandboxRunStartedDto })
  runGrader(
    @CurrentUser() user: JwtPayload,
    @Param('sessionId', ParseIntPipe) sessionId: number,
  ) {
    return this.sessions.runGrader(sessionId, user);
  }

  @Post('sandbox-sessions/:sessionId/reset')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Lay the sample and grader out again, from scratch',
  })
  @ApiResponse({ status: 200, type: SandboxSessionDto })
  reset(
    @CurrentUser() user: JwtPayload,
    @Param('sessionId', ParseIntPipe) sessionId: number,
  ) {
    return this.sessions.reset(sessionId, user);
  }

  @Delete('sandbox-sessions/:sessionId')
  @ApiOperation({ summary: 'End the session and remove its container' })
  @ApiResponse({ status: 200, type: SandboxSessionDto })
  end(
    @CurrentUser() user: JwtPayload,
    @Param('sessionId', ParseIntPipe) sessionId: number,
  ) {
    return this.sessions.end(sessionId, user);
  }
}
