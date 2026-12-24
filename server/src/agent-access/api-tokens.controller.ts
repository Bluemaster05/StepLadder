import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
  StreamableFile,
} from '@nestjs/common';
import {
  ApiOperation,
  ApiQuery,
  ApiProduces,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { LabsService } from '../labs/labs.service';
import { agentKitFiles, zipKit } from './agentKit';
import { mcpUrl } from './api-tokens.service';
import { appUrl } from './agent-mcp.service';
import { AgentActivityService } from './agent-activity.service';
import { AgentActivityDto } from './dto/agent-activity.dto';
import { Roles } from '../auth/roles.decorator';
import { Role } from '../users/enums/role.enum';
import { CurrentUser } from '../common/decorators/currentUser.decorator';
import { type JwtPayload } from '../common/types/JwtPayload.interface';
import { ApiTokensService } from './api-tokens.service';
import {
  AgentAccessInfoDto,
  ApiTokenDto,
  CreateApiTokenDto,
  CreatedApiTokenDto,
} from './dto/api-token.dto';

/** A teacher's own access tokens, managed from the web app (cookie sign-in). */
@ApiTags('agent-access')
@Controller('agent-access')
@Roles(Role.TEACHER)
export class ApiTokensController {
  constructor(
    private readonly tokens: ApiTokensService,
    private readonly labs: LabsService,
    private readonly activity: AgentActivityService,
  ) {}

  @Get('labs/:labId/activity')
  @ApiOperation({
    summary: 'The MCP calls coding agents made in this lab, newest first',
  })
  @ApiQuery({
    name: 'after',
    required: false,
    type: Number,
    description: 'Only calls newer than this id',
  })
  @ApiQuery({
    name: 'before',
    required: false,
    type: Number,
    description: 'Only calls older than this id, for paging back',
  })
  @ApiQuery({
    name: 'refresh',
    required: false,
    type: String,
    description: 'Comma-separated ids of calls to send again (still running)',
  })
  @ApiResponse({ status: 200, type: AgentActivityDto })
  labActivity(
    @CurrentUser() user: JwtPayload,
    @Param('labId', ParseIntPipe) labId: number,
    @Query('after', new ParseIntPipe({ optional: true })) after?: number,
    @Query('refresh') refresh?: string,
    @Query('before', new ParseIntPipe({ optional: true })) before?: number,
  ) {
    const ids = (refresh ?? '')
      .split(',')
      .map((id) => Number(id))
      .filter((id) => Number.isInteger(id) && id > 0);
    return this.activity.forLab(labId, user, after, ids, before);
  }

  @Get()
  @ApiOperation({ summary: 'My tokens and how to connect an agent' })
  @ApiResponse({ status: 200, type: AgentAccessInfoDto })
  info(@CurrentUser() user: JwtPayload) {
    return this.tokens.info(user);
  }

  @Post('tokens')
  @ApiOperation({
    summary: 'Make a token; the reply is the only time it is shown',
  })
  @ApiResponse({ status: 201, type: CreatedApiTokenDto })
  create(@CurrentUser() user: JwtPayload, @Body() dto: CreateApiTokenDto) {
    return this.tokens.create(user, dto);
  }

  @Post('tokens/:tokenId/revoke')
  @ApiOperation({
    summary: 'Revoke a token; agents using it stop working at once',
  })
  @ApiResponse({ status: 201, type: ApiTokenDto })
  revoke(
    @CurrentUser() user: JwtPayload,
    @Param('tokenId', ParseIntPipe) tokenId: number,
  ) {
    return this.tokens.revoke(user, tokenId);
  }

  @Get('labs/:labId/kit')
  @ApiOperation({
    summary:
      'A starter folder (zip) for developing this lab with a coding agent',
  })
  @ApiProduces('application/zip')
  async kit(
    @CurrentUser() user: JwtPayload,
    @Param('labId', ParseIntPipe) labId: number,
  ): Promise<StreamableFile> {
    const lab = await this.labs.findOne(labId, user);
    const zip = zipKit(
      agentKitFiles(lab, mcpUrl(), `${appUrl()}/teacher/playground/${lab.id}`),
    );
    const slug =
      lab.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'lab';
    return new StreamableFile(Buffer.from(zip), {
      type: 'application/zip',
      disposition: `attachment; filename="stepladder-${slug}-${lab.id}.zip"`,
    });
  }
}
