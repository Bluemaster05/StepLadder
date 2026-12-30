import type { INestApplication } from '@nestjs/common';
import { json, type NextFunction, type Request, type Response } from 'express';
import { bearerToken } from './agentTokens';
import { ApiTokensService } from './api-tokens.service';

/** push_grader sends up to 1 MB of files in one MCP call, base64 making some bigger. */
export const MCP_BODY_LIMIT = '4mb';

/**
 * The MCP endpoint takes bigger JSON bodies than the API's default (100 KB). Call before
 * the app is initialised, so this parser runs before Nest's own; other routes keep theirs.
 * Only for a token that works: the guard checks it too, but only once the body is read, and
 * parsing 4 MB holds up everyone else.
 */
export function applyAgentBodyLimits(app: INestApplication): void {
  const parseBig = json({ limit: MCP_BODY_LIMIT });
  const parse = json();
  const isKnown = async (req: Request) => {
    const token = bearerToken(req.headers.authorization);
    if (!token) return false;
    return await app
      .get(ApiTokensService, { strict: false })
      .authenticate(token)
      .then(
        () => true,
        // The guard says why, unless the body is over the usual size: then it's a 413
        () => false,
      );
  };
  // Its own name: Nest skips adding its JSON parser if it finds one called jsonParser
  app.use(
    '/api/mcp',
    function mcpBodyParser(req: Request, res: Response, next: NextFunction) {
      isKnown(req)
        .then((known) => (known ? parseBig : parse)(req, res, next))
        .catch(next);
    },
  );
}
