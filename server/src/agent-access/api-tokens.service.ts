import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { EntityManager } from '@mikro-orm/postgresql';
import type { JwtPayload } from '../common/types/JwtPayload.interface';
import { User } from '../users/entities/user.entity';
import { hasRole, Role } from '../users/enums/role.enum';
import { getPlatformSettings } from '../grader-configs/graderConfigStore';
import { ApiToken } from './entities/api-token.entity';
import {
  generateToken,
  hashToken,
  MAX_TOKENS_PER_USER,
  TOKEN_LIFETIMES_DAYS,
} from './agentTokens';
import {
  AgentAccessInfoDto,
  ApiTokenDto,
  CreateApiTokenDto,
  CreatedApiTokenDto,
} from './dto/api-token.dto';

const DAY_MS = 24 * 60 * 60 * 1000;
/** lastUsedAt is written at most this often per token. */
const TOUCH_EVERY_MS = 60_000;

/** Who a valid token acts as. */
export interface AgentIdentity {
  user: JwtPayload;
  tokenId: number;
  tokenName: string;
}

/** Why a token was refused, in words for the agent (and the teacher reading its output). */
export class TokenRefusedError extends Error {}

/** Advisory lock namespace for creating tokens (the second key is the teacher's id). */
const TOKEN_CREATE_LOCK = 4_300_002;

function isActive(token: ApiToken, now = Date.now()): boolean {
  return !token.revokedAt && token.expiresAt.getTime() > now;
}

export function toTokenDto(token: ApiToken): ApiTokenDto {
  return {
    id: token.id,
    name: token.name,
    prefix: token.prefix,
    createdAt: token.createdAt.toISOString(),
    expiresAt: token.expiresAt.toISOString(),
    lastUsedAt: token.lastUsedAt?.toISOString() ?? null,
    revokedAt: token.revokedAt?.toISOString() ?? null,
    active: isActive(token),
  };
}

/** The MCP server's public address, for the setup snippets the page shows. */
export function mcpUrl(): string {
  const base =
    process.env.PUBLIC_API_URL ??
    `http://localhost:${process.env.PORT ?? 4000}`;
  return `${base.replace(/\/+$/, '')}/api/mcp`;
}

/** Teachers' personal access tokens for their coding agents. */
@Injectable()
export class ApiTokensService {
  private readonly logger = new Logger(ApiTokensService.name);

  constructor(private readonly em: EntityManager) {}

  async info(user: JwtPayload): Promise<AgentAccessInfoDto> {
    const [tokens, settings] = await Promise.all([
      this.em.find(
        ApiToken,
        { owner: user.id },
        { orderBy: { createdAt: 'desc', id: 'desc' } },
      ),
      getPlatformSettings(this.em),
    ]);
    return {
      enabled: settings.agentAccessEnabled,
      mcpUrl: mcpUrl(),
      tokens: tokens.map(toTokenDto),
      maxTokens: MAX_TOKENS_PER_USER,
      lifetimesDays: [...TOKEN_LIFETIMES_DAYS],
    };
  }

  async create(
    user: JwtPayload,
    dto: CreateApiTokenDto,
  ): Promise<CreatedApiTokenDto> {
    const { token, prefix, hash } = generateToken();
    // Locked per teacher, so two quick creates can't both pass the cap
    const row = await this.em.transactional(async (em) => {
      await em.execute('select pg_advisory_xact_lock(?, ?)', [
        TOKEN_CREATE_LOCK,
        user.id,
      ]);
      const active = await em.count(ApiToken, {
        owner: user.id,
        revokedAt: null,
        expiresAt: { $gt: new Date() },
      });
      if (active >= MAX_TOKENS_PER_USER) {
        throw new ConflictException(
          `You can have at most ${MAX_TOKENS_PER_USER} active tokens. Revoke one first.`,
        );
      }
      const created = em.create(ApiToken, {
        owner: em.getReference(User, user.id),
        name: dto.name.trim(),
        prefix,
        tokenHash: hash,
        expiresAt: new Date(Date.now() + dto.expiresInDays * DAY_MS),
      });
      await em.persist(created).flush();
      return created;
    });
    return { ...toTokenDto(row), token };
  }

  async revoke(user: JwtPayload, tokenId: number): Promise<ApiTokenDto> {
    const token = await this.em.findOne(ApiToken, {
      id: tokenId,
      owner: user.id,
    });
    if (!token) {
      throw new NotFoundException(`Token with id ${tokenId} not found`);
    }
    token.revokedAt ??= new Date();
    await this.em.flush();
    return toTokenDto(token);
  }

  /**
   * Who a bearer token acts as. Throws TokenRefusedError for an unknown, revoked or expired
   * token, an owner who is no longer a teacher, or when an admin turned agent access off.
   */
  /**
   * Refuse a token that is revoked or expired, whose owner is no longer a teacher, or
   * while an admin has turned agent access off. Upload links check their token the same way.
   */
  private async checkUsable(em: EntityManager, row: ApiToken): Promise<void> {
    if (row.revokedAt) throw new TokenRefusedError('This token was revoked');
    if (row.expiresAt.getTime() <= Date.now()) {
      throw new TokenRefusedError(
        'This token has expired. Make a new one on your StepLadder profile.',
      );
    }
    if (!hasRole(row.owner, Role.TEACHER)) {
      throw new TokenRefusedError('Only teachers can use agent access');
    }
    await this.checkEnabled(em);
  }

  /** Refuse while an admin has turned agent access off. */
  async checkEnabled(em: EntityManager = this.em.fork()): Promise<void> {
    const settings = await getPlatformSettings(em);
    if (!settings.agentAccessEnabled) {
      throw new TokenRefusedError('An admin has turned agent access off');
    }
  }

  /** Refuse an upload link whose token can no longer be used. */
  async checkTokenStillUsable(tokenId: number): Promise<void> {
    const em = this.em.fork();
    const row = await em.findOne(
      ApiToken,
      { id: tokenId },
      { populate: ['owner'] },
    );
    if (!row) throw new TokenRefusedError('This token was deleted');
    await this.checkUsable(em, row);
  }

  async authenticate(token: string): Promise<AgentIdentity> {
    const em = this.em.fork();
    const row = await em.findOne(
      ApiToken,
      { tokenHash: hashToken(token) },
      { populate: ['owner'] },
    );
    if (!row) throw new TokenRefusedError('Unknown access token');
    await this.checkUsable(em, row);
    const owner = row.owner;
    const now = Date.now();
    if (!row.lastUsedAt || now - row.lastUsedAt.getTime() >= TOUCH_EVERY_MS) {
      await em
        .nativeUpdate(ApiToken, { id: row.id }, { lastUsedAt: new Date(now) })
        .catch((err: unknown) =>
          this.logger.warn(
            `Failed to note token ${row.id} use: ${String(err)}`,
          ),
        );
    }
    return {
      user: { id: owner.id, email: owner.email, roles: [...owner.roles] },
      tokenId: row.id,
      tokenName: row.name,
    };
  }
}
