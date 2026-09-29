import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Worker } from 'bullmq';
import { GradingJobData } from './types/GradingJobData';
import { EntityManager, wrap } from '@mikro-orm/postgresql';
import { getJobDir, prepareWorkspace } from './prepareWorkspace';
import { getRedisConnection } from './redisConnection';
import { cleanupWorkspace } from './cleanupWorkspace';
import { Submission } from './entities/submission.entity';
import { runContainer } from './dockerRunner';
import * as path from 'path';
import { promises as fs } from 'fs';
import { SubmissionsService } from './submissions.service';
import { GradingStatusEnum } from './enums/gradingStatus.enum';
import { GradingError, toGradingErrorReason } from './gradingError';
@Injectable()
export class GradingWorker implements OnModuleInit, OnModuleDestroy {
  private worker?: Worker<GradingJobData>;

  constructor(
    private readonly entityManager: EntityManager,
    private readonly submissionsService: SubmissionsService,
  ) {}

  onModuleInit() {
    try {
      this.worker = new Worker<GradingJobData>(
        'grading',
        async (job) => {
          const { type, content, instructorCodeName, submissionId } = job.data;

          // Fork the EntityManager for this worker context
          const em = this.entityManager.fork();

          const submission = await em.findOne(
            Submission,
            { id: submissionId },
            { populate: ['solution.step'] },
          );
          if (!submission) {
            throw new Error(`Submission with id ${submissionId} not found`);
          }

          wrap(submission).assign({
            status: GradingStatusEnum.RUNNING,
            gradingStartedAt: new Date(),
            gradingFinishedAt: null,
            gradingError: null,
          });
          await em.flush();

          const totalPoints = submission.solution.step.points;
          const jobDir = getJobDir(submissionId);

          try {
            try {
              await prepareWorkspace(
                submissionId,
                type,
                content,
                instructorCodeName,
                totalPoints,
              );
            } catch (err) {
              throw new GradingError(
                'Could not prepare the grading workspace (the submission or grading file is missing or unreadable)',
                { cause: err },
              );
            }

            const containerResult = await runContainer(jobDir);
            if (containerResult.exitCode !== 0) {
              console.error(
                `Container exited with code ${containerResult.exitCode}`,
              );
              throw new GradingError(
                `Grader exited with code ${containerResult.exitCode}`,
              );
            }

            const parsed = await this.readGradingOutput(jobDir);

            // Cap score at total points if it exceeds
            const finalScore = Math.min(parsed.score, totalPoints);
            await this.applyGrade(
              submissionId,
              finalScore,
              parsed.feedbackHtml,
              em,
            );
          } catch (err) {
            await this.applyError(submissionId, toGradingErrorReason(err), em);
            throw err;
          } finally {
            await cleanupWorkspace(jobDir);
          }
        },
        {
          connection: getRedisConnection(),
          concurrency: 1,
        },
      );

      this.worker.on('error', (err) => console.error('Worker error:', err));
      this.worker.on('failed', (job, err) => {
        console.error(`Job ${job?.id} failed:`, err);
        // Covers failures that never reached the processor's catch, e.g. a job
        // that stalled too many times after the process died mid-grade.
        if (job) {
          void this.applyErrorIfUnfinished(
            job.data.submissionId,
            'Grading job failed before it could finish',
          );
        }
      });
      this.worker.on('completed', (job) =>
        console.log(`Job ${job.id} completed`),
      );
    } catch (err) {
      console.error('Failed to initialize GradingWorker:', err);
      throw err;
    }
  }

  async onModuleDestroy() {
    if (this.worker) {
      await this.worker.close();
    }
  }

  private async readGradingOutput(
    jobDir: string,
  ): Promise<{ score: number; feedbackHtml: string }> {
    let raw: string;
    try {
      raw = await fs.readFile(path.join(jobDir, 'out', 'out.json'), 'utf-8');
    } catch (err) {
      throw new GradingError('Grader did not write out/out.json', {
        cause: err,
      });
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch (err) {
      throw new GradingError('Grader output out.json is not valid JSON', {
        cause: err,
      });
    }

    //Validate grading output
    if (
      typeof parsed !== 'object' ||
      parsed === null ||
      !('score' in parsed) ||
      !('feedbackHtml' in parsed) ||
      typeof parsed.score !== 'number' ||
      !Number.isFinite(parsed.score) ||
      parsed.score < 0 ||
      typeof parsed.feedbackHtml !== 'string'
    ) {
      throw new GradingError(
        'Grader output must be {"score": <non-negative number>, "feedbackHtml": <string>}',
      );
    }

    return { score: parsed.score, feedbackHtml: parsed.feedbackHtml };
  }

  async applyGrade(
    submissionId: number,
    score: number,
    feedbackHtml: string,
    em?: EntityManager,
  ) {
    const entityManager = em || this.entityManager;
    const submission = await entityManager.findOne(
      Submission,
      { id: submissionId },
      { populate: ['solution.step'] },
    );
    if (!submission) {
      throw new Error(`Submission with id ${submissionId} not found`);
    }
    wrap(submission).assign({
      grade: score,
      feedback_html: feedbackHtml,
      status: GradingStatusEnum.GRADED,
      gradingError: null,
      gradingFinishedAt: new Date(),
    });
    await entityManager.flush();

    // After auto-grading, evaluate step completion
    try {
      await this.submissionsService.evaluateStepCompletion(
        submission.solution,
        entityManager,
      );
    } catch (err) {
      console.error('Error evaluating step completion after auto-grade:', err);
    }
  }

  /** Record a grading failure. No grade is stored, so it can't be mistaken for a real 0. */
  async applyError(submissionId: number, reason: string, em?: EntityManager) {
    const entityManager = em || this.entityManager;
    const submission = await entityManager.findOne(
      Submission,
      { id: submissionId },
      { populate: ['solution.step'] },
    );
    if (!submission) {
      return;
    }
    wrap(submission).assign({
      grade: null,
      feedback_html: '',
      status: GradingStatusEnum.ERROR,
      gradingError: reason,
      gradingFinishedAt: new Date(),
    });
    await entityManager.flush();

    // The attempt still counts, so ATTEMPT_THRESHOLD steps may now be complete
    try {
      await this.submissionsService.evaluateStepCompletion(
        submission.solution,
        entityManager,
      );
    } catch (err) {
      console.error(
        'Error evaluating step completion after grading error:',
        err,
      );
    }
  }

  private async applyErrorIfUnfinished(submissionId: number, reason: string) {
    try {
      const em = this.entityManager.fork();
      const submission = await em.findOne(Submission, {
        id: submissionId,
        status: {
          $in: [GradingStatusEnum.QUEUED, GradingStatusEnum.RUNNING],
        },
      });
      if (submission) {
        await this.applyError(submissionId, reason, em);
      }
    } catch (err) {
      console.error(
        `Failed to mark submission ${submissionId} as errored:`,
        err,
      );
    }
  }
}
