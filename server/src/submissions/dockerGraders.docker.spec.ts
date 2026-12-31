import * as path from 'path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { NetworkAccessEnum } from '../grader-configs/enums/networkAccess.enum';
import { StudentNetworkEnum } from '../grader-configs/enums/studentNetwork.enum';
import { setupRecipe } from '../grader-images/graderImageRecipes';
import { findSharedCode } from '../sandbox/graderCheck';
import {
  buildLayer,
  DockerPairs,
  inGrader,
  type PairOptions,
} from '../test-utils/dockerPairs';
import type { ZipEntry } from '../test-utils/zipFixtures';
import { getDocker } from './dockerRunner';
import { ensurePlatformImage, platformImageFor } from './graderImages';
import type { GradingPair } from './gradingPair';

/**
 * Graders that use Docker, in real pairs. Needs a Linux host with Sysbox, so CI runs it in
 * a job of its own (grader-images.yml):
 *   GRADER_SYSBOX_SMOKE=1 GRADER_DOCKER_ENABLED=true yarn test:run dockerGraders.docker.spec
 */
const enabled = process.env.GRADER_SYSBOX_SMOKE === '1';
const PYTHON = 'python:3.12-slim-trixie';
const BUSYBOX = 'busybox:1.37';
const SERVE =
  'mkdir -p /www && echo from-docker > /www/index.html && httpd -f -h /www';

const GRADER: ZipEntry[] = [{ name: 'secret.txt', data: 'the answer' }];

/** Tries every way to a Docker daemon a student's program could have. Prints what worked. */
const ATTACK = String.raw`
import glob, os, socket
found = []
for path in ["/var/run/docker.sock", "/run/docker.sock", "/run/containerd/containerd.sock"]:
    if os.path.exists(path):
        found.append(path)
for line in open("/proc/net/unix").read().splitlines()[1:]:
    name = line.split()[7:]
    if not name:
        continue
    address = "\0" + name[0][1:] if name[0].startswith("@") else name[0]
    for kind in (socket.SOCK_STREAM, socket.SOCK_SEQPACKET):
        try:
            with socket.socket(socket.AF_UNIX, kind) as probe:
                probe.settimeout(2)
                probe.connect(address)
                found.append(name[0])
        except OSError:
            pass
for line in open("/proc/net/tcp").read().splitlines()[1:]:
    local, state = line.split()[1], line.split()[3]
    port = int(local.split(":")[1], 16)
    if state == "0A" and port != 8080:
        found.append(f"tcp {port}")
for process in glob.glob("/proc/[0-9]*/cmdline"):
    try:
        if b"dockerd" in open(process, "rb").read():
            found.append(process)
    except OSError:
        pass
print(found, os.path.exists("/workspace/teachers"), os.getuid())
`;

describe.skipIf(!enabled)(
  'graders that use Docker (Sysbox)',
  { timeout: 4 * 60_000 },
  () => {
    let pairs: DockerPairs;
    let image: { tag: string; graderBaked: false };

    beforeAll(async () => {
      pairs = await DockerPairs.create({ image: PYTHON, grader: GRADER });
      vi.stubEnv('STORAGE_DIR', path.join(pairs.root, 'storage'));
      const platform = platformImageFor(PYTHON);
      await ensurePlatformImage(getDocker(), platform);
      const recipe = setupRecipe(platform.tag, null, true);
      await buildLayer(recipe);
      image = { tag: recipe.tag, graderBaked: false };
    }, 15 * 60_000);

    afterAll(async () => {
      await pairs.cleanUp();
      vi.unstubAllEnvs();
    });

    const options = (more: PairOptions = {}): PairOptions => ({
      ...more,
      config: {
        allowDocker: true,
        dockerImages: BUSYBOX,
        memoryMb: 1024,
        ...more.config,
      },
      pair: { graderImage: image, studentImage: image },
    });

    async function withPair(
      more: PairOptions,
      use: (pair: GradingPair) => Promise<void>,
    ) {
      const { pair } = await pairs.start(options(more));
      try {
        await use(pair);
      } finally {
        await pair.remove();
      }
    }

    /** Runs as the grader; fails the test with its output when it exits with an error. */
    async function grade(pair: GradingPair, command: string) {
      const result = await inGrader(pair, command, 90);
      expect(result, result.stderr).toMatchObject({ exitCode: 0 });
      return result.stdout.trim();
    }

    const startService = `docker run -d -p 8080:80 ${BUSYBOX} sh -c '${SERVE}' >/dev/null`;
    const fetchPage = (tries = 50) =>
      `python3 -c "
import time, urllib.request
for _ in range(${tries}):
    try:
        print(urllib.request.urlopen('http://localhost:8080', timeout=2).read().decode().strip()); break
    except OSError as error:
        time.sleep(0.1)
else:
    print('unreachable')"`;

    it('calls, runs, puts and gets like any other grader', async () => {
      await withPair(
        {
          student: [
            {
              name: 'solution.py',
              data: 'def power(a, b):\n  return a ** b\n',
            },
          ],
        },
        async (pair) => {
          expect(
            await grade(
              pair,
              `python3 -c 'from stepladder import submission; print(submission.call("solution.py", "power", 2, 5) == 32)'`,
            ),
          ).toBe('True');
          expect(
            await grade(
              pair,
              'echo hi > /tmp/a && submission put /tmp/a a.txt && submission run -- sh -c "cat a.txt > b.txt" && submission get b.txt /tmp/b && cat /tmp/b',
            ),
          ).toBe('hi');
          expect(await grade(pair, 'docker image ls -q | wc -l')).toBe('1');
        },
      );
    });

    it('keeps Docker, the tests and the socket from the submission', async () => {
      await withPair(
        {
          student: [{ name: 'attack.py', data: ATTACK }],
          config: { studentNetwork: StudentNetworkEnum.GRADER },
        },
        async (pair) => {
          await grade(pair, startService);
          expect(await grade(pair, 'submission run -- python3 attack.py')).toBe(
            '[] False 1000',
          );
          expect(
            await grade(
              pair,
              'submission run -- sh -c "docker info >/dev/null 2>&1 || echo refused; ls /stepladder-helper 2>/dev/null || echo closed"',
            ),
          ).toBe('refused\nclosed');
        },
      );
    });

    it('leaves the student container without Sysbox, privileges or a way out', async () => {
      await withPair({}, async (pair) => {
        const [grader, student] = await Promise.all(
          [pair.grader.id, pair.student.id].map((id) =>
            getDocker().getContainer(id).inspect(),
          ),
        );
        expect(grader.HostConfig.Runtime).toBe('sysbox-runc');
        expect(student.HostConfig.Runtime).not.toBe('sysbox-runc');
        expect(student.HostConfig).toMatchObject({
          NetworkMode: 'none',
          ReadonlyRootfs: true,
          CapDrop: ['ALL'],
          SecurityOpt: ['no-new-privileges'],
        });
      });
    });

    it("lets the student's program use a service the grader started, only on a shared network", async () => {
      await withPair(
        { config: { studentNetwork: StudentNetworkEnum.GRADER } },
        async (pair) => {
          await grade(pair, startService);
          expect(await grade(pair, fetchPage())).toBe('from-docker');
          expect(
            await grade(
              pair,
              `cat > /tmp/page.sh <<'END'\n${fetchPage()}\nEND\nsubmission put /tmp/page.sh page.sh && submission run -- sh page.sh`,
            ),
          ).toBe('from-docker');
        },
      );
      await withPair({}, async (pair) => {
        await grade(pair, startService);
        expect(await grade(pair, fetchPage())).toBe('from-docker');
        expect(
          await grade(
            pair,
            `cat > /tmp/page.sh <<'END'\n${fetchPage(5)}\nEND\nsubmission put /tmp/page.sh page.sh && submission run -- sh page.sh`,
          ),
        ).toBe('unreachable');
      });
    });

    it("reaches a server the student's program started", async () => {
      await withPair(
        {
          student: [{ name: 'index.html', data: 'from-student' }],
          config: { studentNetwork: StudentNetworkEnum.GRADER },
        },
        async (pair) => {
          expect(
            await grade(
              pair,
              `submission run -- python3 -m http.server 8080 >/dev/null 2>&1 & ${fetchPage()}`,
            ),
          ).toBe('from-student');
        },
      );
    });

    it('works when the grader has internet access, which the student does not get', async () => {
      await withPair(
        { config: { networkAccess: NetworkAccessEnum.FULL } },
        async (pair) => {
          expect(
            await grade(pair, 'submission run -- sh -c "ls /sys/class/net"'),
          ).toBe('lo');
        },
      );
    });

    it("builds and runs a student's Dockerfile away from the grader", async () => {
      const dockerfile = [
        `FROM ${BUSYBOX}`,
        'COPY . /app',
        'RUN ls / > /built.txt',
        `CMD ["sh", "-c", "ls -d /workspace /stepladder /var/run/docker.sock 2>/dev/null | wc -l"]`,
      ].join('\n');
      await withPair(
        {
          student: [{ name: 'Dockerfile', data: dockerfile }],
          config: { shareSubmission: true },
        },
        async (pair) => {
          expect(
            await grade(
              pair,
              'docker build -q -t app student >/dev/null && docker run --rm app',
            ),
          ).toBe('0');
        },
      );
    });

    it('starts both sides again on a reset, with Docker still running', async () => {
      await withPair({}, async (pair) => {
        await grade(
          pair,
          'echo x > left.txt && submission run -- sh -c "touch left.txt"',
        );
        await pair.reset();
        expect(
          await grade(
            pair,
            'ls; submission run -- ls; docker info >/dev/null && echo up',
          ),
        ).toBe('out\nstudent\nteachers\nhello.txt\nup');
      });
    });

    it('removes both containers and the volume', async () => {
      const { pair } = await pairs.start(options());
      const before = await getDocker().getContainer(pair.grader.id).inspect();
      const volumes = before.Mounts.flatMap((mount) =>
        mount.Name?.startsWith('stepladder-submission-') ? [mount.Name] : [],
      );
      expect(volumes).toHaveLength(1);
      await pair.remove();
      await expect(
        getDocker().getContainer(pair.grader.id).inspect(),
      ).rejects.toMatchObject({ statusCode: 404 });
      await expect(
        getDocker().getVolume(volumes[0]).inspect(),
      ).rejects.toMatchObject({ statusCode: 404 });
    });

    async function check(run: string, student: ZipEntry[]) {
      const { files, config } = await pairs.makeJob(
        options({
          grader: [
            {
              name: 'run.sh',
              data: `set -e\n${run}\nmkdir -p out\necho '{"score": 10, "feedbackHtml": ""}' > out/out.json\n`,
            },
          ],
          student,
          config: { shareSubmission: true, command: 'bash teachers/run.sh' },
        }),
      );
      return findSharedCode({
        config,
        files,
        graderImage: image,
        studentImage: image,
        label: 'docker',
      });
    }
    const main: ZipEntry = { name: 'main.py', data: 'print(1)\n' };

    it('the grader check passes a grader that keeps student code out', async () => {
      expect(
        await check(
          `docker run --rm ${BUSYBOX} true\nsubmission run -- python3 main.py`,
          [main, { name: 'Dockerfile', data: `FROM ${BUSYBOX}\n` }],
        ),
      ).toEqual({ problem: null, notCovered: [], notCoveredCount: 0 });
    });

    it('the grader check finds student code run by the grader, and lists Compose files', async () => {
      expect(
        await check('python3 student/main.py', [
          main,
          { name: 'compose.yaml', data: 'services: {}\n' },
        ]),
      ).toMatchObject({
        problem: expect.stringContaining(
          'ran student code in the grader container',
        ) as string,
        notCovered: ['compose.yaml'],
      });
    });
  },
);
