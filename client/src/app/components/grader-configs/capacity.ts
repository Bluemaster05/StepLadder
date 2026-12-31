import type { CapacityRecommendationDto } from './types';

/** Per-container runtime overhead (tmpfs metadata, containerd shim, etc.) in MB. */
export const CONTAINER_OVERHEAD_MB = 96;
/** The student container each isolated run has next to its grader (the setting's default). */
export const STUDENT_CONTAINER_MEMORY_MB = 512;
/** The grader container's memory, when the calculator isn't told another. */
export const TYPICAL_GRADER_MEMORY_MB = 256;

/** What one run takes: its grader container and its student container. */
export function memoryPerRunMb(graderMemoryMb: number): number {
  return (
    Math.max(64, Math.round(graderMemoryMb)) +
    STUDENT_CONTAINER_MEMORY_MB +
    2 * CONTAINER_OVERHEAD_MB
  );
}

/** Default disk cap per Sysbox Docker-in-Docker run, in GB. */
export const DOCKER_RUN_DISK_GB = 10;

export interface ServerPreset {
  label: string;
  cpuCores: number;
  memoryGb: number;
}

export const SERVER_PRESETS: ServerPreset[] = [
  { label: '2 vCPU · 4 GB', cpuCores: 2, memoryGb: 4 },
  { label: '4 vCPU · 8 GB', cpuCores: 4, memoryGb: 8 },
  { label: '8 vCPU · 16 GB', cpuCores: 8, memoryGb: 16 },
  { label: '16 vCPU · 32 GB', cpuCores: 16, memoryGb: 32 },
];

export interface CalculatorDials {
  gradingConcurrency: number;
  sandboxConcurrency: number;
  graderCpuLimit: number;
  maxSandboxSessions: number;
}

export interface CalculatorInput extends CalculatorDials {
  cpuCores: number;
  memoryGb: number;
  typicalGraderMemoryMb: number;
  maxBuildMemoryMb: number;
  includeImageBuild: boolean;
  /** Estimated duration of one submission run, in seconds. */
  avgRunSeconds: number;
  /** Number of students submitting together near a deadline. */
  rushStudents: number;
  dockerEnabled: boolean;
  freeDiskGb: number | null;
}

export type CapacityVerdict = 'comfortable' | 'tight' | 'overcommitted';

export interface CapacityEvaluation {
  verdict: CapacityVerdict;
  headline: string;
  reasons: string[];
  // Memory breakdown (in MB)
  totalMemoryMb: number;
  reserveMemoryMb: number;
  studentMemoryMb: number;
  playgroundMemoryMb: number;
  shellsTypicalMemoryMb: number;
  shellsWorstMemoryMb: number;
  buildMemoryMb: number;
  typicalPeakMemoryMb: number;
  worstCaseMemoryMb: number;
  ramHeadroomMb: number;
  // CPU breakdown
  usableCores: number;
  activeRunners: number;
  maxCpuDemand: number;
  cpuUtilizationPct: number;
  // Queue drain estimates (in seconds)
  rushDrainSeconds: number;
  singleSlotDrainSeconds: number;
  // Docker-in-Docker disk estimate (GB)
  dockerPeakDiskGb: number | null;
}

export function hostReserveMemoryMb(totalMemoryMb: number): number {
  const memoryGb = totalMemoryMb / 1024;
  if (memoryGb <= 4.5) return 2048;
  if (memoryGb <= 8.5) return 3072;
  return 4096;
}

/**
 * Mirrors server/src/grader-configs/capacityRecommendation.ts so the interactive
 * calculator computes identical recommendations for any hypothetical server specs.
 */
export function recommendForSpecs(
  rawCpuCores: number,
  rawMemoryGb: number,
  typicalGraderMemoryMb = TYPICAL_GRADER_MEMORY_MB
): CapacityRecommendationDto {
  const cpuCores = Math.max(1, Math.round(rawCpuCores));
  const memoryMb = Math.max(1024, Math.round(rawMemoryGb * 1024));
  const memoryGb = memoryMb / 1024;
  const graderMem = Math.max(64, Math.round(typicalGraderMemoryMb));

  const graderCpuLimit = cpuCores <= 4 ? 1 : cpuCores <= 8 ? 1.5 : 2;
  const maxGraderMemoryMb = memoryGb <= 4.5 ? 1024 : 2048;
  const maxBuildMemoryMb = memoryGb <= 4.5 ? 1024 : 2048;

  const reserveMb = hostReserveMemoryMb(memoryMb);
  const buildHeadroomMb = Math.round(maxBuildMemoryMb * 0.5);
  const perRunMb = memoryPerRunMb(graderMem);

  const usableCores = Math.max(1, cpuCores - 1);
  let cpuActiveSlots =
    cpuCores <= 2
      ? 2
      : Math.max(2, Math.min(24, Math.round(usableCores / Math.max(1, graderCpuLimit * 0.75))));
  if (cpuCores > 4) cpuActiveSlots = Math.max(cpuActiveSlots, Math.min(8, cpuCores));

  const availableForContainersMb = Math.max(perRunMb, memoryMb - reserveMb - buildHeadroomMb);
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
    sandboxConcurrency = Math.max(1, Math.min(8, Math.round(activeSlots * 0.3)));
    gradingConcurrency = Math.max(1, activeSlots - sandboxConcurrency);
  }

  const activeRamMb = (gradingConcurrency + sandboxConcurrency) * perRunMb;
  const remainingForShellsMb = Math.max(0, availableForContainersMb - activeRamMb);
  const shellAvgMb = Math.round(perRunMb * 0.5);
  const shellsByRam = Math.floor(remainingForShellsMb / shellAvgMb);
  const maxSandboxSessions =
    memoryGb <= 2.5
      ? 1
      : memoryGb <= 4.5
        ? 1
        : Math.max(2, Math.min(10, Math.min(shellsByRam, Math.round(memoryGb / 3) + 1)));

  const limitingFactor =
    ramActiveSlots < cpuActiveSlots
      ? 'memory'
      : cpuActiveSlots < ramActiveSlots
        ? 'CPU cores'
        : 'CPU and memory';

  return {
    gradingConcurrency,
    sandboxConcurrency,
    graderCpuLimit,
    maxSandboxSessions,
    maxGraderMemoryMb,
    maxBuildMemoryMb,
    summary:
      `Sized for ${cpuCores} vCPU${cpuCores === 1 ? '' : 's'} and ${memoryGb.toFixed(1)} GB RAM ` +
      `(assuming ~${graderMem + STUDENT_CONTAINER_MEMORY_MB} MB graders; bounded primarily by ${limitingFactor}).` +
      // COPY-AUDIT: claude-opus
      (ramMaxTotal === 1 ? ' Only one run fits in memory at a time.' : ''),
  };
}

export function evaluateCapacity(input: CalculatorInput): CapacityEvaluation {
  const cpuCores = Math.max(1, input.cpuCores);
  const totalMemoryMb = Math.max(1024, Math.round(input.memoryGb * 1024));
  const gradingConcurrency = Math.max(1, Math.round(input.gradingConcurrency));
  const sandboxConcurrency = Math.max(1, Math.round(input.sandboxConcurrency));
  const maxSandboxSessions = Math.max(0, Math.round(input.maxSandboxSessions));
  const graderCpuLimit = Math.max(0.25, input.graderCpuLimit);
  const perRunMb = memoryPerRunMb(input.typicalGraderMemoryMb);

  const reserveMemoryMb = hostReserveMemoryMb(totalMemoryMb);
  const studentMemoryMb = gradingConcurrency * perRunMb;
  const playgroundMemoryMb = sandboxConcurrency * perRunMb;
  // Open shells mostly idle at ~half their memory cap; worst-case assumes every shell is full
  const shellsTypicalMemoryMb = Math.round(maxSandboxSessions * perRunMb * 0.5);
  const shellsWorstMemoryMb = maxSandboxSessions * perRunMb;
  const buildMemoryMb = input.includeImageBuild ? Math.max(256, input.maxBuildMemoryMb) : 0;

  const typicalPeakMemoryMb =
    reserveMemoryMb + studentMemoryMb + playgroundMemoryMb + shellsTypicalMemoryMb + buildMemoryMb;
  const worstCaseMemoryMb =
    reserveMemoryMb + studentMemoryMb + playgroundMemoryMb + shellsWorstMemoryMb + buildMemoryMb;
  const ramHeadroomMb = totalMemoryMb - typicalPeakMemoryMb;

  const usableCores = Math.max(1, cpuCores - 1);
  const activeRunners = gradingConcurrency + sandboxConcurrency;
  const maxCpuDemand = Number((activeRunners * graderCpuLimit).toFixed(2));
  const cpuUtilizationPct = Math.round((maxCpuDemand / usableCores) * 100);

  const avgRunSeconds = Math.max(1, input.avgRunSeconds);
  const rushStudents = Math.max(1, Math.round(input.rushStudents));
  const singleSlotDrainSeconds = rushStudents * avgRunSeconds;
  const rushDrainSeconds = Math.ceil(rushStudents / gradingConcurrency) * avgRunSeconds;

  const dockerPeakDiskGb = input.dockerEnabled
    ? (activeRunners + maxSandboxSessions) * DOCKER_RUN_DISK_GB
    : null;

  const reasons: string[] = [];
  let verdict: CapacityVerdict = 'comfortable';

  if (typicalPeakMemoryMb > totalMemoryMb) {
    verdict = 'overcommitted';
    reasons.push(
      `Estimated busy-period RAM (${formatGb(typicalPeakMemoryMb)}) exceeds server RAM (${formatGb(totalMemoryMb)}) — high risk of swap thrashing or OOM kills.`
    );
  } else if (typicalPeakMemoryMb > totalMemoryMb * 0.85 || worstCaseMemoryMb > totalMemoryMb * 1.15) {
    verdict = 'tight';
    reasons.push(
      `Busy-period RAM uses ${Math.round((typicalPeakMemoryMb / totalMemoryMb) * 100)}% of the server, leaving only ${formatGb(ramHeadroomMb)} headroom.`
    );
  } else {
    reasons.push(
      `RAM fits comfortably with ~${formatGb(ramHeadroomMb)} free during a full grading rush.`
    );
  }

  if (graderCpuLimit > cpuCores) {
    verdict = 'overcommitted';
    reasons.push(
      `Per-container CPU cap (${graderCpuLimit} vCPU) is higher than the server's ${cpuCores} vCPU${cpuCores === 1 ? '' : 's'}.`
    );
  } else if (maxCpuDemand > cpuCores * 1.6) {
    verdict = 'overcommitted';
    reasons.push(
      `${activeRunners} active runners × ${graderCpuLimit} vCPU = ${maxCpuDemand} vCPU peak demand on ${cpuCores} cores — runs will contend heavily and risk false timeouts.`
    );
  } else if (maxCpuDemand > usableCores * 1.35 && !(cpuCores <= 2 && activeRunners <= 2)) {
    if (verdict === 'comfortable') verdict = 'tight';
    reasons.push(
      `All ${activeRunners} active runners peaking together ask for ${maxCpuDemand} vCPUs (${usableCores} usable after 1 core for OS/DB/API); expect slower runs when student and playground queues are both full.`
    );
  } else {
    reasons.push(
      `CPU demand (${maxCpuDemand} vCPU peak across ${activeRunners} active slot${activeRunners === 1 ? '' : 's'}) leaves headroom for Postgres, Redis, and the web app.`
    );
  }

  if (dockerPeakDiskGb !== null && input.freeDiskGb !== null && dockerPeakDiskGb > input.freeDiskGb) {
    if (verdict === 'comfortable') verdict = 'tight';
    reasons.push(
      `Docker-in-Docker runs can reserve up to ${dockerPeakDiskGb} GB across all slots, above the ${input.freeDiskGb.toFixed(1)} GB currently free.`
    );
  }

  const headline =
    verdict === 'comfortable'
      ? 'Comfortable fit'
      : verdict === 'tight'
        ? 'Tight — test under load'
        : 'Overcommitted — likely to slow down or OOM';

  return {
    verdict,
    headline,
    reasons,
    totalMemoryMb,
    reserveMemoryMb,
    studentMemoryMb,
    playgroundMemoryMb,
    shellsTypicalMemoryMb,
    shellsWorstMemoryMb,
    buildMemoryMb,
    typicalPeakMemoryMb,
    worstCaseMemoryMb,
    ramHeadroomMb,
    usableCores,
    activeRunners,
    maxCpuDemand,
    cpuUtilizationPct,
    rushDrainSeconds,
    singleSlotDrainSeconds,
    dockerPeakDiskGb,
  };
}

export function formatGb(mb: number): string {
  const gb = mb / 1024;
  return gb >= 10 ? `${gb.toFixed(1)} GB` : `${gb.toFixed(2)} GB`;
}

export function formatDuration(seconds: number): string {
  const rounded = Math.max(0, Math.round(seconds));
  if (rounded < 60) return `${rounded}s`;
  const mins = Math.floor(rounded / 60);
  const secs = rounded % 60;
  if (mins < 60) return secs === 0 ? `${mins}m` : `${mins}m ${secs}s`;
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  return remMins === 0 ? `${hrs}h` : `${hrs}h ${remMins}m`;
}
