import { Injectable } from '@nestjs/common';
import { JobDefinition } from '../jobDefinition';
import { GraderImageQueueService } from '../../grader-images/graderImageQueue';

/**
 * Removes dangling (untagged) images and unused build cache. Rebuilding a tag (a forced
 * rebuild, or two builds racing on one tag) leaves the old image behind untagged, and
 * prune-grader-images only removes by tag, so nothing else cleans these up. The API has
 * no Docker access, so this queues the work for the grading worker.
 */
@Injectable()
export class PruneDanglingImagesJob implements JobDefinition {
  readonly key = 'prune-dangling-images';
  readonly name = 'Remove dangling images';
  readonly description =
    'Removes untagged images left behind when an image is rebuilt, and Docker build cache nothing uses. The worker does the removing.';
  readonly defaultEveryMinutes = 24 * 60;

  constructor(private readonly queue: GraderImageQueueService) {}

  async run() {
    await this.queue.enqueuePruneDangling();
    return { queued: 1 };
  }
}
