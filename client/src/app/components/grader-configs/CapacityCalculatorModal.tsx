'use client';

import { useEffect, useState } from 'react';
import {
  SERVER_PRESETS,
  evaluateCapacity,
  formatDuration,
  formatGb,
  recommendForSpecs,
  TYPICAL_GRADER_MEMORY_MB,
  type CalculatorDials,
} from './capacity';
import type { GraderLimitsDto, HostResourcesDto } from './types';
import styles from './grader-configs.module.css';

export interface CapacityCalculatorModalProps {
  hostResources?: HostResourcesDto;
  limits: GraderLimitsDto;
  initialDials: CalculatorDials;
  onApply: (dials: CalculatorDials) => void;
  onClose: () => void;
}

const GRADER_MEMORY_PRESETS = [TYPICAL_GRADER_MEMORY_MB, 512, 1024, 2048];

function clampNumber(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

export function CapacityCalculatorModal({
  hostResources,
  limits,
  initialDials,
  onApply,
  onClose,
}: CapacityCalculatorModalProps) {
  const detectedCores = hostResources?.cpuCores ?? 4;
  const detectedMemoryGb = hostResources
    ? Math.max(1, Number((hostResources.memoryMb / 1024).toFixed(1)))
    : 8;
  const freeDiskGb =
    hostResources?.freeDiskMb !== null && hostResources?.freeDiskMb !== undefined
      ? hostResources.freeDiskMb / 1024
      : null;

  const [cpuCores, setCpuCores] = useState(detectedCores);
  const [memoryGb, setMemoryGb] = useState(detectedMemoryGb);
  const [typicalGraderMemoryMb, setTypicalGraderMemoryMb] = useState(TYPICAL_GRADER_MEMORY_MB);
  const [includeImageBuild, setIncludeImageBuild] = useState(false);
  const [avgRunSeconds, setAvgRunSeconds] = useState(20);
  const [rushStudents, setRushStudents] = useState(30);

  const [gradingConcurrency, setGradingConcurrency] = useState(initialDials.gradingConcurrency);
  const [sandboxConcurrency, setSandboxConcurrency] = useState(initialDials.sandboxConcurrency);
  const [graderCpuLimit, setGraderCpuLimit] = useState(initialDials.graderCpuLimit);
  const [maxSandboxSessions, setMaxSandboxSessions] = useState(initialDials.maxSandboxSessions);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const evaluation = evaluateCapacity({
    cpuCores,
    memoryGb,
    typicalGraderMemoryMb,
    maxBuildMemoryMb: limits.maxBuildMemoryMb,
    includeImageBuild,
    avgRunSeconds,
    rushStudents,
    gradingConcurrency,
    sandboxConcurrency,
    graderCpuLimit,
    maxSandboxSessions,
    dockerEnabled: limits.dockerEnabled,
    freeDiskGb,
  });

  const suggested = recommendForSpecs(cpuCores, memoryGb, typicalGraderMemoryMb);

  const applySuggestedToCalculator = () => {
    setGradingConcurrency(suggested.gradingConcurrency);
    setSandboxConcurrency(suggested.sandboxConcurrency);
    setGraderCpuLimit(suggested.graderCpuLimit);
    setMaxSandboxSessions(suggested.maxSandboxSessions);
  };

  const resetToServer = () => {
    setCpuCores(detectedCores);
    setMemoryGb(detectedMemoryGb);
    setTypicalGraderMemoryMb(TYPICAL_GRADER_MEMORY_MB);
    setGradingConcurrency(initialDials.gradingConcurrency);
    setSandboxConcurrency(initialDials.sandboxConcurrency);
    setGraderCpuLimit(initialDials.graderCpuLimit);
    setMaxSandboxSessions(initialDials.maxSandboxSessions);
  };

  // Scale RAM segments relative to total RAM (or peak RAM if overcommitted) so bars never overflow
  const ramScale = Math.max(evaluation.totalMemoryMb, evaluation.typicalPeakMemoryMb);
  const pct = (mb: number) => `${Math.min(100, (mb / ramScale) * 100).toFixed(1)}%`;
  const cpuBarPct = Math.min(100, Math.round((evaluation.maxCpuDemand / Math.max(1, cpuCores)) * 100));

  const verdictClass =
    evaluation.verdict === 'comfortable'
      ? styles.verdictGood
      : evaluation.verdict === 'tight'
        ? styles.verdictTight
        : styles.verdictOver;

  const isHypotheticalHost =
    hostResources !== undefined &&
    (cpuCores !== detectedCores || Math.abs(memoryGb - detectedMemoryGb) > 0.15);

  return (
    <div
      className={styles.modalBackdrop}
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className={styles.modalDialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby="capacity-calc-title"
      >
        <div className={styles.modalHeader}>
          <div>
            <h2 id="capacity-calc-title" className={styles.modalTitle}>
              Runner capacity calculator
            </h2>
            <p className={styles.modalSubtitle}>
              Model how runner concurrency, CPU caps, and open playground shells fit your current
              server or a larger machine before saving changes.
            </p>
          </div>
          <button type="button" className={styles.button} onClick={onClose} aria-label="Close calculator">
            Close
          </button>
        </div>

        <div className={styles.calcGrid}>
          {/* Left column: inputs */}
          <div className={styles.calcColumn}>
            <div className={styles.calcCard}>
              <div className={styles.calcCardHead}>
                <h3 className={styles.calcSectionTitle}>1. Server specs &amp; workload</h3>
                {hostResources && (
                  <button
                    type="button"
                    className={styles.chipButton}
                    onClick={() => {
                      setCpuCores(detectedCores);
                      setMemoryGb(detectedMemoryGb);
                    }}
                  >
                    This server ({detectedCores} vCPU · {detectedMemoryGb} GB)
                  </button>
                )}
              </div>

              <div className={styles.presetRow} role="group" aria-label="Server size presets">
                {SERVER_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    className={`${styles.chipButton} ${
                      cpuCores === preset.cpuCores && Math.abs(memoryGb - preset.memoryGb) < 0.2
                        ? styles.chipButtonActive
                        : ''
                    }`}
                    onClick={() => {
                      setCpuCores(preset.cpuCores);
                      setMemoryGb(preset.memoryGb);
                    }}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              <div className={styles.calcTwoCol}>
                <label className={styles.field}>
                  <span className={styles.label}>Server CPU cores (vCPUs)</span>
                  <input
                    className={styles.input}
                    type="number"
                    min={1}
                    max={128}
                    step={1}
                    value={cpuCores}
                    onChange={(e) => setCpuCores(clampNumber(Number(e.target.value), 1, 128, 1))}
                  />
                </label>
                <label className={styles.field}>
                  <span className={styles.label}>Server total RAM (GB)</span>
                  <input
                    className={styles.input}
                    type="number"
                    min={1}
                    max={512}
                    step={0.5}
                    value={memoryGb}
                    onChange={(e) => setMemoryGb(clampNumber(Number(e.target.value), 1, 512, 1))}
                  />
                </label>
              </div>

              <div className={styles.calcSubRow}>
                <label className={styles.field}>
                  <span className={styles.label}>Typical grader memory (MB)</span>
                  <input
                    className={styles.input}
                    type="number"
                    min={64}
                    max={16384}
                    step={64}
                    value={typicalGraderMemoryMb}
                    onChange={(e) =>
                      setTypicalGraderMemoryMb(clampNumber(Number(e.target.value), 64, 16384, TYPICAL_GRADER_MEMORY_MB))
                    }
                  />
                </label>
                <div className={styles.presetRow}>
                  {GRADER_MEMORY_PRESETS.map((mb) => (
                    <button
                      key={mb}
                      type="button"
                      className={`${styles.chipButton} ${
                        typicalGraderMemoryMb === mb ? styles.chipButtonActive : ''
                      }`}
                      onClick={() => setTypicalGraderMemoryMb(mb)}
                    >
                      {mb} MB
                    </button>
                  ))}
                </div>
              </div>

              <div className={styles.calcTwoCol}>
                <label className={styles.field}>
                  <span className={styles.label}>Deadline rush (students)</span>
                  <input
                    className={styles.input}
                    type="number"
                    min={1}
                    max={2000}
                    value={rushStudents}
                    onChange={(e) => setRushStudents(clampNumber(Number(e.target.value), 1, 2000, 30))}
                  />
                </label>
                <label className={styles.field}>
                  <span className={styles.label}>Avg grader run time (s)</span>
                  <input
                    className={styles.input}
                    type="number"
                    min={1}
                    max={600}
                    value={avgRunSeconds}
                    onChange={(e) => setAvgRunSeconds(clampNumber(Number(e.target.value), 1, 600, 20))}
                  />
                </label>
              </div>

              <label className={styles.checkboxOption}>
                <input
                  type="checkbox"
                  checked={includeImageBuild}
                  onChange={(e) => setIncludeImageBuild(e.target.checked)}
                />
                Include an active image build (+{limits.maxBuildMemoryMb} MB RAM)
              </label>
            </div>

            <div className={styles.calcCard}>
              <div className={styles.calcCardHead}>
                <h3 className={styles.calcSectionTitle}>2. Runner dials to test</h3>
                <button type="button" className={styles.button} onClick={applySuggestedToCalculator}>
                  Suggest for these specs
                </button>
              </div>

              <div className={styles.dialList}>
                <label className={styles.dialRow}>
                  <div className={styles.dialLabelRow}>
                    <span className={styles.label}>Student grading concurrency</span>
                    <input
                      className={`${styles.input} ${styles.dialNumber}`}
                      type="number"
                      min={1}
                      max={64}
                      value={gradingConcurrency}
                      onChange={(e) =>
                        setGradingConcurrency(clampNumber(Number(e.target.value), 1, 64, 1))
                      }
                    />
                  </div>
                  <input
                    className={styles.slider}
                    type="range"
                    min={1}
                    max={Math.max(16, Math.min(64, cpuCores * 2))}
                    step={1}
                    value={gradingConcurrency}
                    onChange={(e) => setGradingConcurrency(Number(e.target.value))}
                  />
                </label>

                <label className={styles.dialRow}>
                  <div className={styles.dialLabelRow}>
                    <span className={styles.label}>Playground run concurrency</span>
                    <input
                      className={`${styles.input} ${styles.dialNumber}`}
                      type="number"
                      min={1}
                      max={32}
                      value={sandboxConcurrency}
                      onChange={(e) =>
                        setSandboxConcurrency(clampNumber(Number(e.target.value), 1, 32, 1))
                      }
                    />
                  </div>
                  <input
                    className={styles.slider}
                    type="range"
                    min={1}
                    max={12}
                    step={1}
                    value={sandboxConcurrency}
                    onChange={(e) => setSandboxConcurrency(Number(e.target.value))}
                  />
                </label>

                <label className={styles.dialRow}>
                  <div className={styles.dialLabelRow}>
                    <span className={styles.label}>CPU cap per container (vCPUs)</span>
                    <input
                      className={`${styles.input} ${styles.dialNumber}`}
                      type="number"
                      min={0.25}
                      max={64}
                      step={0.25}
                      value={graderCpuLimit}
                      onChange={(e) =>
                        setGraderCpuLimit(clampNumber(Number(e.target.value), 0.25, 64, 1))
                      }
                    />
                  </div>
                  <input
                    className={styles.slider}
                    type="range"
                    min={0.25}
                    max={Math.max(4, Math.min(16, cpuCores))}
                    step={0.25}
                    value={graderCpuLimit}
                    onChange={(e) => setGraderCpuLimit(Number(e.target.value))}
                  />
                </label>

                <label className={styles.dialRow}>
                  <div className={styles.dialLabelRow}>
                    <span className={styles.label}>Playground shells open at once</span>
                    <input
                      className={`${styles.input} ${styles.dialNumber}`}
                      type="number"
                      min={0}
                      max={100}
                      value={maxSandboxSessions}
                      onChange={(e) =>
                        setMaxSandboxSessions(clampNumber(Number(e.target.value), 0, 100, 0))
                      }
                    />
                  </div>
                  <input
                    className={styles.slider}
                    type="range"
                    min={0}
                    max={20}
                    step={1}
                    value={Math.min(20, maxSandboxSessions)}
                    onChange={(e) => setMaxSandboxSessions(Number(e.target.value))}
                  />
                </label>
              </div>
            </div>
          </div>

          {/* Right column: live impact analysis */}
          <div className={styles.calcColumn}>
            <div className={`${styles.verdictBox} ${verdictClass}`} role="status">
              <div className={styles.verdictTitle}>{evaluation.headline}</div>
              {isHypotheticalHost && (
                <p className={styles.verdictNote}>
                  Modeling a hypothetical {cpuCores} vCPU / {memoryGb} GB server (this server is{' '}
                  {detectedCores} vCPU / {detectedMemoryGb} GB).
                </p>
              )}
              <ul className={styles.verdictList}>
                {evaluation.reasons.map((reason) => (
                  <li key={reason}>{reason}</li>
                ))}
              </ul>
            </div>

            <div className={styles.calcCard}>
              <h3 className={styles.calcSectionTitle}>Memory footprint</h3>
              <div className={styles.meterHead}>
                <span>
                  Busy peak: <strong>{formatGb(evaluation.typicalPeakMemoryMb)}</strong> of{' '}
                  {formatGb(evaluation.totalMemoryMb)}
                </span>
                <span className={styles.hint}>
                  Worst-case (all shells full): {formatGb(evaluation.worstCaseMemoryMb)}
                </span>
              </div>
              <div className={styles.meterTrack} aria-hidden="true">
                <div
                  className={`${styles.meterSeg} ${styles.segReserve}`}
                  style={{ width: pct(evaluation.reserveMemoryMb) }}
                  title={`OS, DB, Redis & app: ${formatGb(evaluation.reserveMemoryMb)}`}
                />
                <div
                  className={`${styles.meterSeg} ${styles.segStudent}`}
                  style={{ width: pct(evaluation.studentMemoryMb) }}
                  title={`Student grading slots: ${formatGb(evaluation.studentMemoryMb)}`}
                />
                <div
                  className={`${styles.meterSeg} ${styles.segPlayground}`}
                  style={{ width: pct(evaluation.playgroundMemoryMb) }}
                  title={`Playground runs: ${formatGb(evaluation.playgroundMemoryMb)}`}
                />
                <div
                  className={`${styles.meterSeg} ${styles.segShells}`}
                  style={{ width: pct(evaluation.shellsTypicalMemoryMb) }}
                  title={`Open shells (typical): ${formatGb(evaluation.shellsTypicalMemoryMb)}`}
                />
                {evaluation.buildMemoryMb > 0 && (
                  <div
                    className={`${styles.meterSeg} ${styles.segBuild}`}
                    style={{ width: pct(evaluation.buildMemoryMb) }}
                    title={`Active image build: ${formatGb(evaluation.buildMemoryMb)}`}
                  />
                )}
              </div>
              <dl className={styles.legendList}>
                <div>
                  <dt>
                    <span className={`${styles.swatch} ${styles.segReserve}`} />
                    OS, Postgres, Redis &amp; app
                  </dt>
                  <dd>{formatGb(evaluation.reserveMemoryMb)}</dd>
                </div>
                <div>
                  <dt>
                    <span className={`${styles.swatch} ${styles.segStudent}`} />
                    Student slots ({gradingConcurrency})
                  </dt>
                  <dd>{formatGb(evaluation.studentMemoryMb)}</dd>
                </div>
                <div>
                  <dt>
                    <span className={`${styles.swatch} ${styles.segPlayground}`} />
                    Playground runs ({sandboxConcurrency})
                  </dt>
                  <dd>{formatGb(evaluation.playgroundMemoryMb)}</dd>
                </div>
                <div>
                  <dt>
                    <span className={`${styles.swatch} ${styles.segShells}`} />
                    Open shells ({maxSandboxSessions}, avg 50% RAM)
                  </dt>
                  <dd>{formatGb(evaluation.shellsTypicalMemoryMb)}</dd>
                </div>
                {evaluation.buildMemoryMb > 0 && (
                  <div>
                    <dt>
                      <span className={`${styles.swatch} ${styles.segBuild}`} />
                      Active image build
                    </dt>
                    <dd>{formatGb(evaluation.buildMemoryMb)}</dd>
                  </div>
                )}
              </dl>
            </div>

            <div className={styles.calcCard}>
              <h3 className={styles.calcSectionTitle}>CPU &amp; deadline throughput</h3>
              <div className={styles.meterHead}>
                <span>
                  Peak runner CPU: <strong>{evaluation.maxCpuDemand} vCPU</strong> ({evaluation.activeRunners}{' '}
                  active × {graderCpuLimit} vCPU cap)
                </span>
                <span className={styles.hint}>
                  {evaluation.usableCores} usable core{evaluation.usableCores === 1 ? '' : 's'} (1
                  reserved for OS/DB)
                </span>
              </div>
              <div className={styles.meterTrack} aria-hidden="true">
                <div
                  className={`${styles.meterSeg} ${
                    evaluation.maxCpuDemand > cpuCores
                      ? styles.segDanger
                      : styles.segStudent
                  }`}
                  style={{ width: `${cpuBarPct}%` }}
                />
              </div>

              <div className={styles.throughputBox}>
                <div>
                  <span className={styles.throughputLabel}>
                    {rushStudents} students × {avgRunSeconds}s grader
                  </span>
                  <strong className={styles.throughputValue}>
                    ~{formatDuration(evaluation.rushDrainSeconds)} to clear queue
                  </strong>
                </div>
                <span className={styles.hint}>
                  vs ~{formatDuration(evaluation.singleSlotDrainSeconds)} with 1 student slot
                </span>
              </div>

              {evaluation.dockerPeakDiskGb !== null && (
                <p className={styles.hint}>
                  Docker-in-Docker (Sysbox) is enabled: peak scratch disk across all slots is up to{' '}
                  <strong>{evaluation.dockerPeakDiskGb} GB</strong>
                  {freeDiskGb !== null ? ` (${freeDiskGb.toFixed(1)} GB free on disk)` : ''}.
                </p>
              )}
            </div>

            <div className={styles.calcSuggestionNote}>
              <strong>Recommended for {cpuCores} vCPU / {memoryGb} GB:</strong>{' '}
              {suggested.gradingConcurrency} student · {suggested.sandboxConcurrency} playground ·{' '}
              {suggested.graderCpuLimit} vCPU cap · {suggested.maxSandboxSessions} shells
            </div>
          </div>
        </div>

        <div className={styles.modalFooter}>
          <button type="button" className={styles.button} onClick={resetToServer}>
            Reset to current
          </button>
          <div className={styles.modalFooterRight}>
            <button type="button" className={styles.button} onClick={onClose}>
              Cancel
            </button>
            <button
              type="button"
              className={`${styles.button} ${styles.buttonPrimary}`}
              onClick={() => {
                onApply({
                  gradingConcurrency,
                  sandboxConcurrency,
                  graderCpuLimit,
                  maxSandboxSessions,
                });
                onClose();
              }}
            >
              Apply dials to limits form
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
