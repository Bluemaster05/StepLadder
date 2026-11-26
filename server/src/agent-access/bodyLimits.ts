import type { INestApplication } from '@nestjs/common';
import { json, type NextFunction, type Request, type Response } from 'express';

/** push_grader sends up to 1 MB of files in one MCP call, base64 making some bigger. */
export const MCP_BODY_LIMIT = '4mb';

/**
 * The MCP endpoint takes bigger JSON bodies than the API's default (100 KB). Call before
 * the app is initialised, so this parser runs before Nest's own; other routes keep theirs.
 */
export function applyAgentBodyLimits(app: INestApplication): void {
  const parse = json({ limit: MCP_BODY_LIMIT });
  // Its own name: Nest skips adding its JSON parser if it finds one called jsonParser
  app.use(
    '/api/mcp',
    function mcpBodyParser(req: Request, res: Response, next: NextFunction) {
      parse(req, res, next);
    },
  );
}
