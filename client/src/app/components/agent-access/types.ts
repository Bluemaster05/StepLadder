import type { AgentAccessInfoDto, ApiTokenDto, CreatedApiTokenDto } from '@/lib/api/agent-access.api';

export type { AgentAccessInfoDto, ApiTokenDto, CreatedApiTokenDto };

/** The page that manages tokens; ?lab= picks the lab for the starter kit. */
export const AGENT_ACCESS_PATH = '/teacher/playground/agents';

export function agentAccessHref(labId?: number): string {
  return labId === undefined ? AGENT_ACCESS_PATH : `${AGENT_ACCESS_PATH}?lab=${labId}`;
}

/** The environment variable the setup snippets and starter kit read the token from. */
export const TOKEN_ENV = 'STEPLADDER_TOKEN';

export type TokenState = 'active' | 'revoked' | 'expired';

export function tokenState(token: ApiTokenDto): TokenState {
  if (token.revokedAt) return 'revoked';
  return token.active ? 'active' : 'expired';
}

export interface AgentSetup {
  key: string;
  title: string;
  /** Where it goes, e.g. "Run in a terminal" or a file name. */
  where: string;
  code: string;
}

/** How to connect each agent to the MCP server; the token comes from the environment. */
export function agentSetups(mcpUrl: string): AgentSetup[] {
  return [
    {
      key: 'claude',
      title: 'Claude Code',
      where: 'Run in a terminal, with the token in your environment:',
      code: `claude mcp add --transport http stepladder ${mcpUrl} --header "Authorization: Bearer $${TOKEN_ENV}"`,
    },
    {
      key: 'vscode',
      title: 'VS Code (GitHub Copilot)',
      where: '.vscode/mcp.json (VS Code asks for the token once):',
      code: JSON.stringify(
        {
          inputs: [
            { type: 'promptString', id: 'stepladder-token', description: 'StepLadder access token', password: true },
          ],
          servers: {
            stepladder: {
              type: 'http',
              url: mcpUrl,
              headers: { Authorization: 'Bearer ${input:stepladder-token}' },
            },
          },
        },
        null,
        2
      ),
    },
    {
      key: 'cursor',
      title: 'Cursor',
      where: '.cursor/mcp.json:',
      code: JSON.stringify(
        {
          mcpServers: {
            stepladder: { url: mcpUrl, headers: { Authorization: `Bearer \${env:${TOKEN_ENV}}` } },
          },
        },
        null,
        2
      ),
    },
    {
      key: 'other',
      title: 'Any other MCP client',
      where: 'An HTTP (Streamable HTTP) server with this header:',
      code: `URL:    ${mcpUrl}\nHeader: Authorization: Bearer <your token>`,
    },
  ];
}

export interface KitLabOption {
  id: number;
  name: string;
}
