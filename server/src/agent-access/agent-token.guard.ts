import {
  BadRequestException,
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';
import type { JwtPayload } from '../common/types/JwtPayload.interface';
import {
  ApiTokensService,
  TokenRefusedError,
  type AgentIdentity,
} from './api-tokens.service';
import { bearerToken, TokenRateLimiter } from './agentTokens';

/** Calls one token may make a minute (runs and shells keep their own limits). */
export const AGENT_CALLS_PER_MINUTE = 120;
/** Most messages one request may hold. Few clients batch at all. */
export const MAX_BATCH = 10;

export type AgentRequest = Request & {
  user?: JwtPayload;
  agent?: AgentIdentity;
};

/**
 * Lets in a request with a valid "Authorization: Bearer slp_…" access token, as the
 * token's owner. Routes using it are @Public() to the cookie JWT guard. Sets req.user (so
 * request logs show who it was) and req.agent.
 */
@Injectable()
export class AgentTokenGuard implements CanActivate {
  private readonly limiter = new TokenRateLimiter(AGENT_CALLS_PER_MINUTE);

  constructor(private readonly tokens: ApiTokensService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<AgentRequest>();
    const token = bearerToken(req.headers.authorization);
    if (!token) {
      throw new UnauthorizedException(
        'Send a StepLadder access token as "Authorization: Bearer slp_…". Make one under Agent access in StepLadder.',
      );
    }
    let identity: AgentIdentity;
    try {
      identity = await this.tokens.authenticate(token);
    } catch (err) {
      if (err instanceof TokenRefusedError) {
        throw new UnauthorizedException(err.message);
      }
      throw err;
    }
    const body: unknown = req.body;
    const batch = Array.isArray(body) ? body.length : 1;
    if (batch > MAX_BATCH) {
      throw new BadRequestException(
        `Send at most ${MAX_BATCH} messages in one request.`,
      );
    }
    // Each message of a batch is a call of its own
    for (let i = 0; i < Math.max(1, batch); i++) {
      if (!this.limiter.allow(identity.tokenId)) {
        throw new HttpException(
          `Too many calls: at most ${AGENT_CALLS_PER_MINUTE} a minute per token. Wait a moment.`,
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
    }
    req.user = identity.user;
    req.agent = identity;
    return true;
  }
}
