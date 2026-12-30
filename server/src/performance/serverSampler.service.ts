import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnApplicationShutdown,
} from '@nestjs/common';
import { EntityManager } from '@mikro-orm/postgresql';
import * as os from 'os';
import { type IntervalHistogram, monitorEventLoopDelay } from 'perf_hooks';
import { GradingRun } from '../grading-runs/entities/grading-run.entity';
import { PROCESS_ID } from '../logging/dbLogger';
import { GradingStatusEnum } from '../submissions/enums/gradingStatus.enum';
import { ServerSample } from './entities/server-sample.entity';

const SAMPLE_EVERY_MS = 60_000;
// How often the event loop is checked. An idle loop measures about this, so it is taken off
const LOOP_RESOLUTION_MS = 20;
const NS_PER_MS = 1e6;

function cpuTimes() {
  let idle = 0;
  let total = 0;
  for (const { times } of os.cpus()) {
    idle += times.idle;
    total += times.user + times.nice + times.sys + times.idle + times.irq;
  }
  return { idle, total };
}

/** Records how busy this API process and its machine are, once a minute. */
@Injectable()
export class ServerSampler
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly logger = new Logger(ServerSampler.name);
  private readonly loop: IntervalHistogram = monitorEventLoopDelay({
    resolution: LOOP_RESOLUTION_MS,
  });
  private cpu = cpuTimes();
  private timer?: NodeJS.Timeout;
  private sampling = false;

  constructor(private readonly em: EntityManager) {}

  onApplicationBootstrap() {
    // Tests take samples themselves
    if (process.env.NODE_ENV === 'test') return;
    this.loop.enable();
    this.timer = setInterval(() => void this.tick(), SAMPLE_EVERY_MS);
    this.timer.unref();
  }

  onApplicationShutdown() {
    clearInterval(this.timer);
    this.loop.disable();
  }

  private async tick() {
    // A database that takes over a minute to answer shouldn't get more work piled on
    if (this.sampling) return;
    this.sampling = true;
    try {
      await this.sample();
    } catch (err) {
      this.logger.warn(`Could not save a server sample: ${String(err)}`);
    } finally {
      this.sampling = false;
    }
  }

  async sample(): Promise<void> {
    const cpu = cpuTimes();
    const total = cpu.total - this.cpu.total;
    const idle = cpu.idle - this.cpu.idle;
    this.cpu = cpu;
    const loopDelayMs = this.loop.percentile(99) / NS_PER_MS;
    this.loop.reset();

    const em = this.em.fork();
    const pingStart = performance.now();
    await em.getConnection().execute('select 1');
    const dbPingMs = performance.now() - pingStart;
    const [gradingRunning, gradingQueued] = await Promise.all([
      em.count(GradingRun, { status: GradingStatusEnum.RUNNING }),
      em.count(GradingRun, {
        status: GradingStatusEnum.QUEUED,
        // Not the ones a grading delay is still holding back
        queuedAt: { $lte: new Date() },
      }),
    ]);

    await em.insert(ServerSample, {
      createdAt: new Date(),
      processId: PROCESS_ID,
      cpuPercent: total > 0 ? (1 - idle / total) * 100 : 0,
      memoryPercent: (1 - os.freemem() / os.totalmem()) * 100,
      eventLoopDelayMs: Math.max(0, loopDelayMs - LOOP_RESOLUTION_MS),
      dbPingMs,
      gradingRunning,
      gradingQueued,
    });
  }
}
