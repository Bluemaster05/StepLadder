import Docker from 'dockerode';
import * as os from 'os';

const isWindows = os.platform() === 'win32';

const docker = isWindows
  ? new Docker()
  : new Docker({ socketPath: '/var/run/docker.sock' });

export async function runContainer(jobDir: string) {
  const imageName = 'node:20-bullseye';

  // Pull the image if it doesn't exist
  try {
    await docker.pull(imageName);
  } catch (err: any) {
    if (err.statusCode === 404) {
      throw new Error(`Docker image not found: ${imageName}`);
    }
  }

  const container = await docker.createContainer({
    Image: imageName,

    Cmd: ['bash', '/workspace/teachers/run.sh'],

    WorkingDir: '/workspace',

    HostConfig: {
      Binds: [`${jobDir}:/workspace`],

      NetworkMode: 'none',

      Memory: 512 * 1024 * 1024,
      CpuShares: 512,
      PidsLimit: 128,

      AutoRemove: true,

      SecurityOpt: ['no-new-privileges'],
    },
  });

  await container.start();

  const logStream = await container.logs({
    follow: true,
    stdout: true,
    stderr: true,
  });

  let output = '';

  logStream.on('data', (chunk) => {
    output += chunk.toString();
  });

  logStream.on('error', (err) => {
    console.error('Log stream error:', err);
  });

  const TIMEOUT = 200000; // 200 seconds You can change this dakota if you need more timeout

  const result = await Promise.race([
    container.wait(),
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error('Timeout')), TIMEOUT),
    ),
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
}
