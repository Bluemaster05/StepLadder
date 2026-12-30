import {
  BadRequestException,
  CallHandler,
  ExecutionContext,
  Injectable,
} from '@nestjs/common';
import { EntityManager } from '@mikro-orm/postgresql';
import type { Request } from 'express';
import type { Observable } from 'rxjs';
import { ZipUploadInterceptor } from '../common/uploads/zip-upload.interceptor';
import {
  RateLimiter,
  TooManyRequestsException,
} from '../common/rateLimit/rateLimiter';
import type { JwtPayload } from '../common/types/JwtPayload.interface';
import { StepsService } from '../steps/steps.service';
import { isFileSubmissionType, WRITTEN_ANSWER_ONLY } from './submissionFiles';

const HOUR_MS = 60 * 60 * 1000;
/** Submissions one person may send in an hour, over all steps. */
export const MAX_SUBMISSIONS_PER_HOUR = 120;

type SignedInRequest = Request & { user?: JwtPayload };

/**
 * Reads a submission's form. Anyone signed in can post to this route, so the step is looked
 * up before its file is read: only people who can open the step get to send one, and only as
 * big as the step takes.
 */
@Injectable()
export class SubmissionUploadInterceptor extends ZipUploadInterceptor {
  private readonly limiter = new RateLimiter(MAX_SUBMISSIONS_PER_HOUR, HOUR_MS);
  // Two are used
  protected override readonly maxFields = 5;

  constructor(
    em: EntityManager,
    private readonly stepsService: StepsService,
  ) {
    super(em);
  }

  override async intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Promise<Observable<unknown>> {
    const { user } = context.switchToHttp().getRequest<SignedInRequest>();
    if (user && !this.limiter.allow(String(user.id))) {
      throw new TooManyRequestsException(
        'Too many submissions in the last hour. Try again later.',
      );
    }
    return await super.intercept(context, next);
  }

  protected override async beforeFile(req: SignedInRequest): Promise<number> {
    const { user } = req;
    const form = req.body as Record<string, unknown>;
    const stepId = form.step_id;
    if (!user || typeof stepId !== 'string' || !/^\d{1,9}$/.test(stepId)) {
      throw new BadRequestException('Send step_id before the file.');
    }
    // 404 unless they can open it
    const step = await this.stepsService.findOne(Number(stepId), user);
    if (!isFileSubmissionType(step.submissionType.type)) {
      throw new BadRequestException(WRITTEN_ANSWER_ONLY);
    }
    // The exact size is checked again once it's here
    return step.maxUploadMb;
  }
}
