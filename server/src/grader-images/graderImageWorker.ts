import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { EntityManager } from '@mikro-orm/postgresql';
import { Worker } from 'bullmq';
import {
  getQueuePrefix,
  getRedisConnection,
} from '../submissions/redisConnection';
import { stackOf } from '../logging/stackOf';
import { GraderImageBuild } from './entities/grader-image-build.entity';
import { GraderImageBuildStatusEnum } from './enums/graderImageBuild.enum';
import { GraderImageBuilder } from './graderImageBuilder';
import { DockerStorageService } from './dockerStorage.service';
import {
  GRADER_IMAGE_QUEUE,
  GraderImageQueueService,
  type GraderImageJobData,
} from './graderImageQueue';

/**
 * Runs the grader-images queue in the worker process, one build at a time and apart from
 * the grading queue, so a long build doesn't hold up grading.
 */
@Injectable()
export class GraderImageWorker
  implements OnModuleInit, OnApplicationBootstrap, OnModuleDestroy
{
  private worker?: Worker<GraderImageJobData>;
  private readonly logger = new Logger(GraderImageWorker.name);

  constructor(
    private readonly entityManager: EntityManager,
    private readonly builder: GraderImageBuilder,
    private readonly queue: GraderImageQueueService,
    private readonly dockerStorage: DockerStorageService,
  ) {}

  onModuleInit() {
    this.worker = new Worker<GraderImageJobData>(
      GRADER_IMAGE_QUEUE,
      async (job) => {
        const em = this.entityManager.fork();
        switch (job.data.action) {
          case 'build':
            await this.builder.buildJob(em, job.data.tag, job.data.force);
            return;
          case 'inventory':
            await this.dockerStorage.inventory(em);
            return;
          case 'prune-dangling':
            await this.dockerStorage.pruneDangling(em);
            return;
          case 'prune': {
            const result = await this.builder.prune(em, job.data.tags);
            this.logger.log(
              `Pruned grader images: ${result.removed} removed, ${result.kept} kept`,
            );
            // The storage page shows what's left
            await this.dockerStorage.afterRemoval(em, job.data.tags, result);
            return;
          }
        }
      },
      {
        connection: getRedisConnection(),
        prefix: getQueuePrefix(),
        concurrency: 1,
      },
    );
    this.worker.on('error', (err) =>
      this.logger.error('Grader image worker error', stackOf(err)),
    );
    this.worker.on('failed', (job, err) =>
      this.logger.error(
        `Grader image job ${job?.id ?? '?'} failed`,
        stackOf(err),
      ),
    );
  }

  /**
   * Builds left QUEUED or BUILDING when the worker last stopped (or queued while Redis
   * was down) are queued again. This is the only worker, so nothing is still building them.
   */
  async onApplicationBootstrap() {
    try {
      const em = this.entityManager.fork();
      const unfinished = await em.find(GraderImageBuild, {
        status: {
          $in: [
            GraderImageBuildStatusEnum.QUEUED,
            GraderImageBuildStatusEnum.BUILDING,
          ],
        },
      });
      for (const row of unfinished) {
        row.status = GraderImageBuildStatusEnum.QUEUED;
      }
      await em.flush();
      for (const row of unfinished) {
        await this.queue.enqueueBuild(row.tag);
      }
    } catch (err) {
      this.logger.error(
        'Failed to requeue unfinished image builds',
        stackOf(err),
      );
    }
  }

  async onModuleDestroy() {
    await this.worker?.close();
  }
}
