import {
  Controller,
  Get,
  Header,
  NotFoundException,
  Param,
  Req,
} from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { EntityManager } from '@mikro-orm/postgresql';
import type { Request } from 'express';
import { Public } from '../common/decorators/public.decorator';
import { getPlatformSettings } from '../grader-configs/graderConfigStore';
import { agentDoc, isAgentDocName, llmsTxt } from './agentDocs';
import { apiBaseUrl } from './mcp.controller';

/** The agent guides as plain markdown, for agents (or people) that read URLs. */
@ApiExcludeController()
@Controller('agent-docs')
@Public()
export class AgentDocsController {
  constructor(private readonly em: EntityManager) {}

  @Get()
  @Header('Content-Type', 'text/plain; charset=utf-8')
  index(@Req() req: Request): string {
    return llmsTxt(apiBaseUrl(req));
  }

  @Get('llms.txt')
  @Header('Content-Type', 'text/plain; charset=utf-8')
  llms(@Req() req: Request): string {
    return llmsTxt(apiBaseUrl(req));
  }

  @Get(':name')
  @Header('Content-Type', 'text/markdown; charset=utf-8')
  async doc(@Param('name') name: string): Promise<string> {
    const bare = name.replace(/\.md$/, '');
    if (!isAgentDocName(bare)) {
      throw new NotFoundException(`No guide called ${bare}`);
    }
    return agentDoc(bare, await getPlatformSettings(this.em));
  }
}
