import {
  BadRequestException,
  CanActivate,
  ConflictException,
  Controller,
  ExecutionContext,
  GoneException,
  HttpCode,
  Injectable,
  NotFoundException,
  Param,
  Post,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { EntityManager } from '@mikro-orm/postgresql';
import type { Request } from 'express';
import { Public } from '../common/decorators/public.decorator';
import { ZipUploadInterceptor } from '../common/uploads/zip-upload.interceptor';
import { isZipUpload } from '../common/uploads/zip-file.pipe';
import { User } from '../users/entities/user.entity';
import { hasRole, Role } from '../users/enums/role.enum';
import { LabsService } from '../labs/labs.service';
import { LabSampleKindEnum } from '../labs/enums/labSampleKind.enum';
import { readUploadCode, type UploadLink } from './uploadLinks';
import { UploadLinksService } from './upload-links.service';
import { AgentActivityService } from './agent-activity.service';
import { ApiTokensService, TokenRefusedError } from './api-tokens.service';

type UploadRequest = Request & { uploadLink?: UploadLink };

/**
 * Checks the link before the file is read, so a bad or used link never gets to stream a
 * file onto the server.
 */
@Injectable()
export class UploadLinkGuard implements CanActivate {
  constructor(
    private readonly links: UploadLinksService,
    private readonly tokens: ApiTokensService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<UploadRequest>();
    const code = req.params.code;
    const read = readUploadCode(typeof code === 'string' ? code : '');
    if ('error' in read) throw new GoneException(read.error);
    if (await this.links.isUsed(read.link)) {
      throw new GoneException(
        'This upload link was already used; ask for a new one',
      );
    }
    // A link stops working with its token: revoking it, or an admin turning agent access off
    try {
      if (read.link.tokenId !== undefined) {
        await this.tokens.checkTokenStillUsable(read.link.tokenId);
      } else {
        await this.tokens.checkEnabled();
      }
    } catch (err) {
      if (err instanceof TokenRefusedError) {
        throw new GoneException(
          `This upload link no longer works: ${err.message}`,
        );
      }
      throw err;
    }
    req.uploadLink = read.link;
    return true;
  }
}

/**
 * Where agents upload files with a one-time link from the create_upload_link tool:
 *   curl -F file=@grader.zip <link>
 * The link itself is the permission, so no token or cookie is needed.
 */
@ApiExcludeController()
@Controller('agent-uploads')
@Public()
export class AgentUploadsController {
  constructor(
    private readonly em: EntityManager,
    private readonly links: UploadLinksService,
    private readonly labs: LabsService,
    private readonly activity: AgentActivityService,
  ) {}

  @Post(':code')
  @HttpCode(200)
  @UseGuards(UploadLinkGuard)
  @UseInterceptors(ZipUploadInterceptor)
  async upload(
    @Param('code') _code: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Req() req: UploadRequest,
  ) {
    const link = req.uploadLink;
    if (!link) throw new GoneException('This upload link is not valid');
    if (!file) {
      throw new BadRequestException(
        'Send the file as multipart form field "file", e.g. curl -F file=@grader.zip <link>',
      );
    }
    if (
      (link.kind === 'grader' || link.sampleKind === 'ZIP') &&
      !isZipUpload(file)
    ) {
      throw new BadRequestException('This link takes a .zip file');
    }
    const owner = await this.em.findOne(User, { id: link.userId });
    if (!owner || !hasRole(owner, Role.TEACHER)) {
      throw new NotFoundException('This upload link is not valid');
    }
    if (!(await this.links.consume(link))) {
      throw new ConflictException(
        'This upload link was already used; ask for a new one',
      );
    }
    const user = { id: owner.id, email: owner.email, roles: [...owner.roles] };
    const startedAt = Date.now();
    const tool = link.kind === 'grader' ? 'upload grader' : 'upload sample';
    const args = { fileName: file.originalname, bytes: file.size };
    const record = (ok: boolean, result: string) =>
      this.activity.record({
        ownerId: owner.id,
        tokenId: link.tokenId ?? null,
        tokenName: link.agentName,
        labId: link.labId,
        tool,
        args,
        ok,
        result,
        durationMs: Date.now() - startedAt,
      });
    try {
      if (link.kind === 'grader') {
        const lab = await this.labs.uploadGrader(link.labId, user, file);
        const message = `Grader uploaded to lab ${lab.id} (${lab.graderOriginalName ?? 'grader.zip'}). Run samples with run_samples.`;
        await record(true, message);
        return { ok: true, message, labId: lab.id };
      }
      const sample = await this.labs.addSample(
        link.labId,
        user,
        {
          name: link.sampleName ?? file.originalname,
          kind:
            link.sampleKind === 'FILE'
              ? LabSampleKindEnum.FILE
              : LabSampleKindEnum.ZIP,
          expectedScore: link.expectedScore ?? undefined,
        },
        file,
      );
      const message = `Sample "${sample.name}" (id ${sample.id}) added to lab ${link.labId}.`;
      await record(true, message);
      return { ok: true, message, labId: link.labId, sampleId: sample.id };
    } catch (err) {
      await record(
        false,
        err instanceof Error ? err.message : 'The upload failed',
      );
      throw err;
    }
  }
}
