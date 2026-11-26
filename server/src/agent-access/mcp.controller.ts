import {
  Controller,
  Delete,
  Get,
  Logger,
  Post,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { Public } from '../common/decorators/public.decorator';
import { stackOf } from '../logging/stackOf';
import { AgentTokenGuard, type AgentRequest } from './agent-token.guard';
import { AgentMcpService } from './agent-mcp.service';

/** Where this API is reached from outside, for links the tools hand back (upload links). */
export function apiBaseUrl(req: Request): string {
  const configured = process.env.PUBLIC_API_URL?.trim();
  if (configured) return configured.replace(/\/+$/, '');
  return `${req.protocol}://${req.get('host') ?? 'localhost'}`;
}

function methodNotAllowed(res: Response) {
  res.status(405).json({
    jsonrpc: '2.0',
    error: {
      code: -32000,
      message:
        'Method not allowed: this server is stateless; POST requests only.',
    },
    id: null,
  });
}

/**
 * The MCP server for teachers' coding agents (Streamable HTTP, stateless): every POST gets
 * a fresh server and transport acting as the access token's owner. See AgentMcpService.
 */
@ApiExcludeController()
@Controller('mcp')
@Public()
@UseGuards(AgentTokenGuard)
export class McpController {
  private readonly logger = new Logger(McpController.name);

  constructor(private readonly mcp: AgentMcpService) {}

  @Post()
  async post(@Req() req: AgentRequest, @Res() res: Response): Promise<void> {
    const agent = req.agent;
    if (!agent) throw new UnauthorizedException();
    const server = this.mcp.createServer(agent, apiBaseUrl(req));
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
    });
    res.on('close', () => {
      void transport.close();
      void server.close();
    });
    try {
      await server.connect(transport);
      // The JSON body was parsed already (see applyAgentBodyLimits)
      await transport.handleRequest(req, res, req.body);
    } catch (err) {
      this.logger.error('MCP request failed', stackOf(err));
      if (!res.headersSent) {
        res.status(500).json({
          jsonrpc: '2.0',
          error: { code: -32603, message: 'Internal server error' },
          id: null,
        });
      }
    }
  }

  @Get()
  get(@Res() res: Response) {
    methodNotAllowed(res);
  }

  @Delete()
  remove(@Res() res: Response) {
    methodNotAllowed(res);
  }
}
