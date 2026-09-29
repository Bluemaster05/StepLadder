import Docker from 'dockerode';
import * as os from 'os';
import { GradingError } from './gradingError';

const isWindows = os.platform() === 'win32';

const docker = isWindows
  ? new Docker()
  : new Docker({ socketPath: '/var/run/docker.sock' });

const IMAGE_NAME = 'node:20-bullseye';
const TIMEOUT = 200000; // 200 seconds You can change this dakota if you need more timeout
const MAX_OUTPUT_LENGTH = 1024 * 1024; // Only keep the first 1MB of container logs

function getStatusCode(err: unknown): number | undefined {
  if (typeof err === 'object' && err !== null && 'statusCode' in err) {
    const { statusCode } = err;
    return typeof statusCode === 'number' ? statusCode : undefined;
  }
  return undefined;
}

async function ensureImage(imageName: string) {
  try {
    await docker.getImage(imageName).inspect();
    return;
  } catch (err) {
    if (getStatusCode(err) !== 404) {
      throw err;
    }
  }

  // docker.pull resolves once the pull *starts*; wait for the stream to finish
  const stream = await docker.pull(imageName);
  await new Promise<void>((resolve, reject) => {
    docker.modem.followProgress(stream, (err: Error | null) =>
      err ? reject(err) : resolve(),
    );
  });
}

export async function runContainer(jobDir: string) {
  await ensureImage(IMAGE_NAME);

  const container = await docker.createContainer({
    Image: IMAGE_NAME,

    Cmd: ['bash', '/workspace/teachers/run.sh'],

    WorkingDir: '/workspace',

    HostConfig: {
      Binds: [`${jobDir}:/workspace`],

      NetworkMode: 'none',

      Memory: 512 * 1024 * 1024,
      CpuShares: 512,
      PidsLimit: 128,

      // Removed manually below; AutoRemove can delete a fast-exiting
      // container before wait() attaches, causing a 404.
      AutoRemove: false,

      SecurityOpt: ['no-new-privileges'],
    },
  });

  let timeoutHandle: NodeJS.Timeout | undefined;

  try {
    await container.start();

    const logStream = await container.logs({
      follow: true,
      stdout: true,
      stderr: true,
    });

    let output = '';

    logStream.on('data', (chunk: Buffer) => {
      if (output.length < MAX_OUTPUT_LENGTH) {
        output += chunk.toString().slice(0, MAX_OUTPUT_LENGTH - output.length);
      }
    });

    logStream.on('error', (err) => {
      console.error('Log stream error:', err);
    });

    const result = await Promise.race([
      container.wait() as Promise<{ StatusCode: number }>,
      new Promise<never>((_, reject) => {
        timeoutHandle = setTimeout(
          () =>
            reject(
              new GradingError(
                `Grading timed out after ${TIMEOUT / 1000} seconds`,
              ),
            ),
          TIMEOUT,
        );
      }),
    ]).catch(async (err) => {
      await container.kill().catch(() => {});
      throw err;
    });

    if (result.StatusCode !== 0) {
      console.error('Container output:', output);
    }

    return {
      exitCode: result.StatusCode,
      output,
    };
  } finally {
    clearTimeout(timeoutHandle);
    await container.remove({ force: true }).catch((err) => {
      console.error('Failed to remove grading container:', err);
    });
  }
}
