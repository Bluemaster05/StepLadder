import { DEFAULT_ISOLATION_SETTINGS } from './graderConfigDefaults';

export type HostSpecsSource = 'docker' | 'api';

export interface HostResources {
  cpuCores: number;
  memoryMb: number;
  freeDiskMb: number | null;
  totalDiskMb: number | null;
  /** Whether CPU and RAM were read from the grading Docker host or the API host. */
  source: HostSpecsSource;
}

export interface CapacityRecommendation {
  gradingConcurrency: number;
  sandboxConcurrency: number;
  graderCpuLimit: number;
  maxSandboxSessions: number;
  maxGraderMemoryMb: number;
  maxBuildMemoryMb: number;
  /** Short explanation of the limiting factor and headroom for this machine. */
  summary: string;
}

export interface RecommendCapacityOptions {
  /** Assumed memory per grader container in MB. */
  typicalGraderMemoryMb?: number;
  /** Assumed memory per student container in MB: an isolated run takes both at once. */
  typicalStudentMemoryMb?: number;
}

/** The student container does most of the work, so an isolated grader needs little. */
const TYPICAL_GRADER_MEMORY_MB = 256;

/** Per-container runtime overhead (tmpfs metadata, containerd shim, etc.) in MB. */
export const CONTAINER_OVERHEAD_MB = 96;

/** Host memory reserved for OS, Postgres, Redis, API and web client, in MB. */
export function hostReserveMemoryMb(totalMemoryMb: number): number {
  const memoryGb = totalMemoryMb / 1024;
  if (memoryGb <= 4.5) return 2048;
  if (memoryGb <= 8.5) return 3072;
  return 4096;
}

/**
 * Suggests runner concurrency, per-container CPU cap, shell count, and memory ceilings
 * for a host with the given CPU cores and RAM.
 */
export function recommendCapacity(
  rawCpuCores: number,
  rawMemoryMb: number,
  options: RecommendCapacityOptions = {},
): CapacityRecommendation {
  const cpuCores = Math.max(1, Math.round(rawCpuCores));
  const memoryMb = Math.max(1024, Math.round(rawMemoryMb));
  const memoryGb = memoryMb / 1024;
  const typicalGraderMemoryMb = Math.max(
    64,
    Math.round(options.typicalGraderMemoryMb ?? TYPICAL_GRADER_MEMORY_MB),
  );

  // Per-container CPU cap: fast enough for single-threaded compiles without letting one
  // runaway submission lock up the whole server.
  const graderCpuLimit = cpuCores <= 4 ? 1 : cpuCores <= 8 ? 1.5 : 2;

  // Tight 4 GB hosts benefit from lower memory ceilings so one build or heavy grader
  // can't push the box into swap.
  const maxGraderMemoryMb = memoryGb <= 4.5 ? 1024 : 2048;
  const maxBuildMemoryMb = memoryGb <= 4.5 ? 1024 : 2048;

  const reserveMb = hostReserveMemoryMb(memoryMb);
  const buildHeadroomMb = Math.round(maxBuildMemoryMb * 0.5);
  const typicalStudentMemoryMb =
    options.typicalStudentMemoryMb ??
    DEFAULT_ISOLATION_SETTINGS.studentMemoryMb;
  // What one run (or shell) takes, in its two containers
  const perRunMb =
    typicalGraderMemoryMb + typicalStudentMemoryMb + 2 * CONTAINER_OVERHEAD_MB;

  // CPU budget: always leave at least 1 core for the OS, database, Redis, and web API.
  const usableCores = Math.max(1, cpuCores - 1);
  let cpuActiveSlots: number;
  if (cpuCores <= 2) {
    // 1 student + 1 playground slot; playground runs are sporadic so they rarely collide.
    cpuActiveSlots = 2;
  } else {
    cpuActiveSlots = Math.max(
      2,
      Math.min(
        24,
        Math.round(usableCores / Math.max(1, graderCpuLimit * 0.75)),
      ),
    );
    // Graders often wait for the drive, so one slot per core up to 8 worked best in the
    // load tests (loadtest/reports/2026-12-28-ssd).
    if (cpuCores > 4) {
      cpuActiveSlots = Math.max(cpuActiveSlots, Math.min(8, cpuCores));
    }
  }

  // RAM budget: how many active runs fit comfortably alongside host services
  // and occasional image builds.
  const availableForContainersMb = Math.max(
    perRunMb,
    memoryMb - reserveMb - buildHeadroomMb,
  );
  // Keep at least a small slice for idle shells when computing active runner slots
  const ramMaxTotal = Math.floor(availableForContainersMb / perRunMb);
  const ramActiveSlots =
    memoryGb <= 4.5
      ? Math.min(2, ramMaxTotal)
      : Math.max(2, Math.floor((availableForContainersMb * 0.75) / perRunMb));

  const activeSlots = Math.max(2, Math.min(cpuActiveSlots, ramActiveSlots));

  let gradingConcurrency: number;
  let sandboxConcurrency: number;
  if (activeSlots <= 2) {
    gradingConcurrency = 1;
    sandboxConcurrency = 1;
  } else {
    // Give ~70% of active slots to student submissions and ~30% to playground runs
    sandboxConcurrency = Math.max(
      1,
      Math.min(8, Math.round(activeSlots * 0.3)),
    );
    gradingConcurrency = Math.max(1, activeSlots - sandboxConcurrency);
  }

  // Playground shells are mostly idle on CPU and typically use a fraction of their RAM cap
  const activeRamMb = (gradingConcurrency + sandboxConcurrency) * perRunMb;
  const remainingForShellsMb = Math.max(
    0,
    availableForContainersMb - activeRamMb,
  );
  const shellAvgMb = Math.round(perRunMb * 0.5);
  const shellsByRam = Math.floor(remainingForShellsMb / shellAvgMb);
  const maxSandboxSessions =
    memoryGb <= 2.5
      ? 1
      : memoryGb <= 4.5
        ? 1
        : Math.max(
            2,
            Math.min(10, Math.min(shellsByRam, Math.round(memoryGb / 3) + 1)),
          );

  const limitingFactor =
    ramActiveSlots < cpuActiveSlots
      ? 'memory'
      : cpuActiveSlots < ramActiveSlots
        ? 'CPU cores'
        : 'CPU and memory';

  const summary =
    `Sized for ${cpuCores} vCPU${cpuCores === 1 ? '' : 's'} and ${memoryGb.toFixed(1)} GB RAM ` +
    `(assuming ~${typicalGraderMemoryMb + typicalStudentMemoryMb} MB graders; bounded primarily by ${limitingFactor}, ` +
    `leaving ~${(reserveMb / 1024).toFixed(0)} GB RAM and 1+ core for the app, Postgres, and Redis).` +
    // COPY-AUDIT: claude-opus
    (ramMaxTotal === 1 ? ' Only one run fits in memory at a time.' : '');

  return {
    gradingConcurrency,
    sandboxConcurrency,
    graderCpuLimit,
    maxSandboxSessions,
    maxGraderMemoryMb,
    maxBuildMemoryMb,
    summary,
  };
}
