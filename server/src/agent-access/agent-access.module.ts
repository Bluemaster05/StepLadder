import { Module } from '@nestjs/common';
import { LabsModule } from '../labs/labs.module';
import { GraderConfigsModule } from '../grader-configs/grader-configs.module';
import { ApiTokensController } from './api-tokens.controller';
import { ApiTokensService } from './api-tokens.service';
import { AgentTokenGuard } from './agent-token.guard';
import { AgentMcpService } from './agent-mcp.service';
import { McpController } from './mcp.controller';
import { AgentDocsController } from './agent-docs.controller';
import {
  AgentUploadsController,
  UploadLinkGuard,
} from './agent-uploads.controller';
import { UploadLinksService } from './upload-links.service';
import { AgentActivityService } from './agent-activity.service';

/**
 * Teachers' coding agents in the grading playground: access tokens, the MCP server at
 * /api/mcp, one-time upload links, the agent guides, and the starter kit.
 */
@Module({
  imports: [LabsModule, GraderConfigsModule],
  controllers: [
    ApiTokensController,
    McpController,
    AgentDocsController,
    AgentUploadsController,
  ],
  providers: [
    ApiTokensService,
    AgentTokenGuard,
    AgentMcpService,
    UploadLinksService,
    UploadLinkGuard,
    AgentActivityService,
  ],
})
export class AgentAccessModule {}
