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
import { AgentActivityService } from './agent-activity.service';
import { toolCallsIn, toolReply } from './agentActivity';

/** Where this API is reached from outside, for links the tools hand back (upload links). */
export function apiBaseUrl(req: Request): string {
  const configured = process.env.PUBLIC_API_URL?.trim();
  if (configured) return configured.replace(/\/+$/, '');
  return `${req.protocol}://${req.get('host') ?? 'localhost'}`;
}

/** The SDK's transport, telling us about each message it sends back (to record replies). */
class WatchedTransport extends StreamableHTTPServerTransport {
  onReply?: (message: unknown) => void;

  override async send(
    ...args: Parameters<StreamableHTTPServerTransport['send']>
  ): Promise<void> {
    this.onReply?.(args[0]);
    return super.send(...args);
  }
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

  constructor(
    private readonly mcp: AgentMcpService,
    private readonly activity: AgentActivityService,
  ) {}

  @Post()
  async post(@Req() req: AgentRequest, @Res() res: Response): Promise<void> {
    const agent = req.agent;
    if (!agent) throw new UnauthorizedException();
    const server = this.mcp.createServer(agent, apiBaseUrl(req));
    const transport = new WatchedTransport({
      sessionIdGenerator: undefined,
    });

    // Record each tool call, so the teacher can watch what their agent does: a row when it
    // starts, filled in when its reply goes out
    const pending = new Map<
      string | number,
      { callId: number | null; tool: string; startedAt: number }
    >();
    // Calls that never got a reply: the client went away
    let closed = false;
    const finishUnanswered = () => {
      for (const call of pending.values()) {
        void this.activity.finish(
          call.callId,
          call.tool,
          false,
          'No reply: the agent disconnected before the call finished.',
          Date.now() - call.startedAt,
        );
      }
      pending.clear();
    };
    // Registered before the awaits below, so a disconnect during them isn't missed
    res.on('close', () => {
      closed = true;
      finishUnanswered();
      void transport.close();
      void server.close();
    });

    for (const call of toolCallsIn(req.body)) {
      pending.set(call.id, {
        callId: await this.activity.start(agent, call.name, call.args),
        tool: call.name,
        startedAt: Date.now(),
      });
    }
    if (closed) {
      // Gone while the calls were recorded: don't run tools for nobody
      finishUnanswered();
      return;
    }
    transport.onReply = (message) => {
      const reply = toolReply(message);
      const call = reply ? pending.get(reply.id) : undefined;
      if (!reply || !call) return;
      pending.delete(reply.id);
      void this.activity.finish(
        call.callId,
        call.tool,
        reply.ok,
        reply.text,
        Date.now() - call.startedAt,
      );
    };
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
