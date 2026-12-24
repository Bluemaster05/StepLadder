import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { EntityManager } from '@mikro-orm/postgresql';
import type { JwtPayload } from '../common/types/JwtPayload.interface';
import { stackOf } from '../logging/stackOf';
import { Lab } from '../labs/entities/lab.entity';
import { SandboxSession } from '../labs/entities/sandbox-session.entity';
import { User } from '../users/entities/user.entity';
import { ApiToken } from './entities/api-token.entity';
import { AgentToolCall } from './entities/agent-tool-call.entity';
import type { AgentIdentity } from './api-tokens.service';
import {
  createdLabId,
  labIdArg,
  sessionIdArg,
  shortenArgs,
  shortenResult,
} from './agentActivity';
import { AgentToolCallDto, AgentActivityDto } from './dto/agent-activity.dto';

/** Longer than any tool call can take (the longest waits are 240 s), with room to spare. */
export const ABANDONED_CALL_MS = 10 * 60 * 1000;

/** Most calls one page of a lab's activity holds. */
export const ACTIVITY_PAGE_SIZE = 100;

function toDto(call: AgentToolCall): AgentToolCallDto {
  return {
    id: call.id,
    tool: call.tool,
    tokenName: call.tokenName,
    args: call.args ?? null,
    ok: call.ok ?? null,
    result: call.result ?? null,
    durationMs: call.durationMs ?? null,
    createdAt: call.createdAt.toISOString(),
  };
}

/**
 * Records the MCP tool calls agents make, and lists them per lab for the teacher.
 * Recording never gets in the way of a call: failures are only logged.
 */
@Injectable()
export class AgentActivityService {
  private readonly logger = new Logger(AgentActivityService.name);

  constructor(private readonly em: EntityManager) {}

  /** The lab a call is about: its labId, or its shell's lab. */
  private async labFor(em: EntityManager, args: unknown, userId: number) {
    const labId = labIdArg(args);
    if (labId !== null) {
      return (await em.count(Lab, { id: labId, owner: userId })) > 0
        ? labId
        : null;
    }
    const sessionId = sessionIdArg(args);
    if (sessionId !== null) {
      const session = await em.findOne(
        SandboxSession,
        { id: sessionId, owner: userId },
        { fields: ['lab'] },
      );
      return session?.lab.id ?? null;
    }
    return null;
  }

  /** Note a call as it starts; returns its row id, or null if it couldn't be saved. */
  async start(
    agent: AgentIdentity,
    tool: string,
    args: unknown,
  ): Promise<number | null> {
    try {
      const em = this.em.fork();
      const labId = await this.labFor(em, args, agent.user.id);
      const call = em.create(AgentToolCall, {
        owner: em.getReference(User, agent.user.id),
        token: em.getReference(ApiToken, agent.tokenId),
        tokenName: agent.tokenName,
        lab: labId === null ? null : em.getReference(Lab, labId),
        tool,
        args: shortenArgs(args),
      });
      await em.persist(call).flush();
      return call.id;
    } catch (err) {
      this.logger.warn(`Failed to record an agent call: ${stackOf(err)}`);
      return null;
    }
  }

  /** Fill in how a call ended. */
  async finish(
    callId: number | null,
    tool: string,
    ok: boolean,
    resultText: string,
    durationMs: number,
  ): Promise<void> {
    if (callId === null) return;
    try {
      const em = this.em.fork();
      const created = ok ? createdLabId(tool, resultText) : null;
      await em.nativeUpdate(
        AgentToolCall,
        { id: callId },
        {
          ok,
          result: shortenResult(resultText),
          durationMs,
          // A new lab's own creation shows in its activity
          ...(created !== null && {
            lab: em.getReference(Lab, created),
          }),
        },
      );
    } catch (err) {
      this.logger.warn(`Failed to record an agent call: ${stackOf(err)}`);
    }
  }

  /** Record something an agent did outside MCP (an upload by link), already finished. */
  async record(entry: {
    ownerId: number;
    tokenId: number | null;
    tokenName: string;
    labId: number;
    tool: string;
    args: unknown;
    ok: boolean;
    result: string;
    durationMs: number;
  }): Promise<void> {
    try {
      const em = this.em.fork();
      const call = em.create(AgentToolCall, {
        owner: em.getReference(User, entry.ownerId),
        token:
          entry.tokenId === null
            ? null
            : em.getReference(ApiToken, entry.tokenId),
        tokenName: entry.tokenName,
        lab: em.getReference(Lab, entry.labId),
        tool: entry.tool,
        args: shortenArgs(entry.args),
        ok: entry.ok,
        result: shortenResult(entry.result),
        durationMs: entry.durationMs,
      });
      await em.persist(call).flush();
    } catch (err) {
      this.logger.warn(`Failed to record an agent upload: ${stackOf(err)}`);
    }
  }

  /**
   * A lab's agent calls, newest first. With `after`, only calls newer than that id, plus the
   * current state of `refresh` (calls the page shows as still running).
   */
  /**
   * A call is finished by the server process that ran it. If that process stopped mid-call
   * (a restart or crash), nothing else will, so a call still running long after any tool
   * could take is marked failed here.
   */
  private async closeAbandoned(labId: number): Promise<void> {
    await this.em.nativeUpdate(
      AgentToolCall,
      {
        lab: labId,
        ok: null,
        createdAt: { $lt: new Date(Date.now() - ABANDONED_CALL_MS) },
      },
      {
        ok: false,
        result:
          'No reply: the server stopped while this call was running (for example a restart).',
      },
    );
  }

  async forLab(
    labId: number,
    user: JwtPayload,
    after?: number,
    refresh: number[] = [],
    before?: number,
  ): Promise<AgentActivityDto> {
    const lab = await this.em.count(Lab, { id: labId, owner: user.id });
    if (lab === 0)
      throw new NotFoundException(`Lab with id ${labId} not found`);
    await this.closeAbandoned(labId);
    const rows = await this.em.find(
      AgentToolCall,
      {
        lab: labId,
        $and: [
          ...(after !== undefined ? [{ id: { $gt: after } }] : []),
          ...(before !== undefined ? [{ id: { $lt: before } }] : []),
        ],
      },
      { orderBy: { id: 'desc' }, limit: ACTIVITY_PAGE_SIZE + 1 },
    );
    const calls = rows.slice(0, ACTIVITY_PAGE_SIZE);
    const updated =
      refresh.length > 0
        ? await this.em.find(
            AgentToolCall,
            { lab: labId, id: { $in: refresh.slice(0, ACTIVITY_PAGE_SIZE) } },
            { orderBy: { id: 'desc' } },
          )
        : [];
    return {
      items: calls.map(toDto),
      updated: updated.map(toDto),
      hasMore: rows.length > ACTIVITY_PAGE_SIZE,
    };
  }
}
