"use client";

import type { ReactNode } from "react";
import { DashboardTableSkeleton, PipelineSkeleton, RailRowSkeletons } from "./DashboardSkeletons";
import { LoadingText, useRevealClass } from "@/app/components/skeleton";
import { AppLink } from "@/app/components/app-link";
import { useNow } from "@/app/components/grading-status";
import type { GradingHealthDto, GradingRunsSummaryDto } from "@/lib/api/grading-runs.api";
import type { AppLogListItemDto, LoggingSettingsDto } from "@/lib/api/admin-logs.api";
import type { PlatformJobDto } from "@/lib/api/admin-jobs.api";
import type { GraderLimitsDto } from "@/lib/api/grader-configs.api";
import type { PlatformCourseTotalsDto } from "@/lib/api/courses.api";
import type { UserListResponseDto } from "@/lib/api/users.api";
import { formatDuration } from "@/app/components/grading-status";
import { TruncatedText } from "@/app/components/tooltip";
import { formatRelativeTime } from "@/app/components/grading-runs/types";
import { JobStatusPill } from "@/app/components/jobs/JobStatusPill";
import { formatUntil, jobScheduleLabel } from "@/app/components/jobs/types";
import { LogLevelPill } from "@/app/components/admin-logs/LogPills";
import { LOG_SOURCE_LABELS, REQUEST_LOG_MODE_LABELS } from "@/app/components/admin-logs/types";
import styles from "./DashboardPanels.module.css";
import adminStyles from "./AdminDashboard.module.css";
import { LoadError } from "@/app/components/load-error";

const RUNS_HREF = "/teacher/grading-runs";
const LOGS_HREF = "/teacher/logs";
const PERFORMANCE_HREF = "/teacher/performance";
const USERS_HREF = "/teacher/users";
const JOBS_HREF = "/teacher/jobs";
const CONFIGS_HREF = "/teacher/grader-configs";

/** A count from one page of results; `hasMore` means there were more than the page held. */
export interface CappedCount {
  count: number;
  hasMore: boolean;
}

export interface AdminDashboardData {
  userCounts: UserListResponseDto["counts"] | null;
  /** Across every course, archived ones included */
  courseTotals: PlatformCourseTotalsDto | null;
  health: GradingHealthDto | null;
  summary: GradingRunsSummaryDto | null;
  /** App errors in the last 24 hours */
  errors: CappedCount | null;
  /** Requests that failed with a 5xx in the last 24 hours */
  failedRequests: CappedCount | null;
  /** Null when they couldn't be loaded */
  recentLogs: AppLogListItemDto[] | null;
  jobs: PlatformJobDto[] | null;
  limits: GraderLimitsDto | null;
  settings: LoggingSettingsDto | null;
  configCount: number | null;
}

export const EMPTY_ADMIN_DASHBOARD: AdminDashboardData = {
  userCounts: null,
  courseTotals: null,
  health: null,
  summary: null,
  errors: null,
  failedRequests: null,
  recentLogs: [],
  jobs: [],
  limits: null,
  settings: null,
  configCount: null,
};

export interface AdminDashboardViewProps extends AdminDashboardData {
  userName: string;
  /** Null until the browser's date is known */
  today: Date | null;
  loading: boolean;
  /** Why what the page is about couldn't be loaded */
  loadError: string | null;
  onRetry: () => void;
}

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

function formatCapped(value: CappedCount): string {
  return value.hasMore ? `${value.count}+` : String(value.count);
}

function statusState(
  health: GradingHealthDto | null,
  summary: GradingRunsSummaryDto | null
): { label: string; dotClass: string } | null {
  if (health && health.workersOnline === null) {
    return { label: "Redis unreachable · autograding paused", dotClass: styles.statusDotError };
  }
  if (health && health.workersOnline === 0) {
    return { label: "No grading workers online · autograding paused", dotClass: styles.statusDotError };
  }
  if (summary && summary.counts.error > 0) {
    return {
      label: `${plural(summary.counts.error, "grading run")} failed in the last 7 days`,
      dotClass: styles.statusDotError,
    };
  }
  if (health || summary) {
    return { label: "Workers and grading queue operating normally", dotClass: styles.statusDotOk };
  }
  return null;
}

function percent(part: number, whole: number): number {
  return whole > 0 ? (part / whole) * 100 : 0;
}

export function AdminDashboardView({
  userName: _userName,
  today,
  loading,
  loadError,
  onRetry,
  userCounts,
  courseTotals,
  health,
  summary,
  errors,
  failedRequests,
  recentLogs,
  jobs,
  limits,
  settings,
  configCount,
}: AdminDashboardViewProps) {
  const reveal = useRevealClass(loading);
  void _userName;
  // Zero until it runs in the browser. `today` is midnight, so it can't stand in for now
  const nowMs = useNow(today !== null);
  const counts = summary?.counts;
  const failureRate = counts && counts.total > 0 ? Math.round(percent(counts.error, counts.total)) : null;
  /** A platform setting's value, or a dash when it couldn't be loaded. */
  const settingValue = (value: ReactNode) => (
    <LoadingText loading={loading} width="7ch">
      {value ?? "—"}
    </LoadingText>
  );
  const status = statusState(health, summary);

  const courseCards = [
    {
      label: "Courses",
      value: courseTotals && courseTotals.activeCourses + courseTotals.archivedCourses,
      detail: courseTotals && `${courseTotals.activeCourses} active · ${courseTotals.archivedCourses} archived`,
    },
    {
      label: "Assignments",
      value: courseTotals && courseTotals.visibleAssignments + courseTotals.hiddenAssignments,
      detail: courseTotals && `${courseTotals.visibleAssignments} published · ${plural(courseTotals.hiddenAssignments, "draft")}`,
    },
    {
      label: "Enrollments",
      value: courseTotals && courseTotals.studentEnrollments + courseTotals.teachingAssistantEnrollments,
      detail:
        courseTotals &&
        `${plural(courseTotals.studentEnrollments, "student")} · ${plural(courseTotals.teachingAssistantEnrollments, "TA")}`,
    },
  ];

  const bar = counts
    ? [
        { key: "graded", label: "Graded", value: counts.graded, className: adminStyles.segGraded },
        { key: "failed", label: "Failed", value: counts.error, className: adminStyles.segFailed },
        { key: "running", label: "Running", value: counts.running, className: adminStyles.segRunning },
        { key: "queued", label: "Queued", value: counts.queued, className: adminStyles.segQueued },
      ]
    : [];

  if (loadError) {
    return (
      <div className={styles.page}>
        <div className={styles.mainColumn}>
          <h1 className={styles.welcomeTitle}>Platform overview</h1>
          <LoadError message={loadError} onRetry={onRetry} />
        </div>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <div className={styles.mainColumn}>
        <header className={styles.pageHeader}>
          <div className={styles.pageHeaderText}>
            <p className={styles.welcomeDate}>
              {today?.toLocaleDateString("en-US", {
                weekday: "long",
                month: "long",
                day: "numeric",
                year: "numeric",
              })}
            </p>
            <h1 className={styles.welcomeTitle}>Platform overview</h1>
            {(loading || status) && (
              <p className={styles.welcomeNote}>
                {status?.dotClass && <i className={`${styles.statusDot} ${status.dotClass}`} aria-hidden="true" />}
                <LoadingText loading={loading} width="26ch">
                  {status?.label}
                </LoadingText>
              </p>
            )}
          </div>
          <div className={styles.headerActions}>
            <AppLink href={USERS_HREF} className={styles.secondaryButton}>
              Manage users
            </AppLink>
            <AppLink href={LOGS_HREF} className={styles.secondaryButton}>
              View logs
            </AppLink>
          </div>
        </header>

        <section className={styles.stats} aria-label="Summary">
          <div className={styles.statCard}>
            <div className={styles.statTop}>
              <span>Users</span>
            </div>
            <p className={styles.statValue}>
              <LoadingText loading={loading}>{userCounts?.all ?? "—"}</LoadingText>
            </p>
            {(loading || userCounts) && (
              <p className={styles.statSub}>
                <LoadingText loading={loading} width="30ch">
                  {userCounts &&
                    `${plural(userCounts.STUDENT, "student")} · ${plural(userCounts.TEACHER, "teacher")} · ${plural(userCounts.PLATFORM_ADMIN, "admin")}`}
                </LoadingText>
              </p>
            )}
          </div>

          <div className={styles.statCard}>
            <div className={styles.statTop}>
              <span>Grading workers</span>
            </div>
            <p
              className={`${styles.statValue} ${
                health && !health.workersOnline ? adminStyles.valueWarning : ""
              }`}
            >
              <LoadingText loading={loading}>{health ? (health.workersOnline ?? "Offline") : "—"}</LoadingText>
              </p>
              <p className={styles.statSub}>
                <LoadingText loading={loading} width="20ch">
                  {health ? `${health.queued} queued · ${health.running} running` : "Online now"}
                </LoadingText>
              </p>
          </div>

          <div className={styles.statCard}>
            <div className={styles.statTop}>
              <span>Runs this week</span>
            </div>
            <p className={styles.statValue}>
              <LoadingText loading={loading}>{counts?.total ?? "—"}</LoadingText>
            </p>
            <p className={styles.statSub}>
              <LoadingText loading={loading} width="24ch">
                {counts
                  ? `${counts.error} failed${failureRate !== null ? ` · ${failureRate}% failure rate` : ""}`
                  : "Last 7 days"}
              </LoadingText>
            </p>
          </div>

          <div className={styles.statCard}>
            <div className={styles.statTop}>
              <span>Errors today</span>
            </div>
            <p
              className={`${styles.statValue} ${errors && errors.count > 0 ? adminStyles.valueWarning : ""}`}
            >
              <LoadingText loading={loading}>{errors ? formatCapped(errors) : "—"}</LoadingText>
              </p>
              <p className={styles.statSub}>
                <LoadingText loading={loading} width="30ch">
                  {failedRequests
                    ? `${formatCapped(failedRequests)} failed ${failedRequests.count === 1 && !failedRequests.hasMore ? "request" : "requests"} · last 24 hours`
                    : "Last 24 hours"}
                </LoadingText>
              </p>
          </div>
        </section>

        <section className={adminStyles.totals} aria-label="Course totals">
          {courseCards.map((card) => (
            <div key={card.label} className={styles.statCard}>
              <div className={styles.statTop}>
                <span>{card.label}</span>
              </div>
              <p className={styles.statValue}>
                <LoadingText loading={loading}>{card.value ?? "—"}</LoadingText>
              </p>
              {(loading || card.detail) && (
                <p className={styles.statSub}>
                  <LoadingText loading={loading} width="22ch">
                    {card.detail}
                  </LoadingText>
                </p>
              )}
            </div>
          ))}
        </section>

        <section aria-label="Grading pipeline">
          <div className={styles.sectionHead}>
            <h2 className={styles.sectionTitle}>Grading pipeline</h2>
            <AppLink href={`${RUNS_HREF}?range=7d`} className={styles.textLink}>
              View grading runs →
            </AppLink>
          </div>
          {loading ? (
            <PipelineSkeleton />
          ) : !counts ? (
            <p className={styles.emptyCard}>Grading runs could not be loaded</p>
          ) : (
            <div className={`${adminStyles.card} ${reveal}`}>
              {counts.total === 0 ? (
                <p className={adminStyles.muted}>No grading runs in the last 7 days</p>
              ) : (
                <div
                  className={adminStyles.bar}
                  role="img"
                  aria-label={bar.map((part) => `${part.value} ${part.label.toLowerCase()}`).join(", ")}
                >
                  {bar
                    .filter((part) => part.value > 0)
                    .map((part) => (
                      <span
                        key={part.key}
                        className={`${adminStyles.segment} ${part.className}`}
                        style={{ width: `${percent(part.value, counts.total)}%` }}
                      />
                    ))}
                </div>
              )}
              <div className={adminStyles.legend}>
                {bar.map((part) => (
                  <span key={part.key} className={adminStyles.legendItem}>
                    <i className={`${adminStyles.legendDot} ${part.className}`} aria-hidden="true" />
                    {part.label} <strong>{part.value}</strong>
                  </span>
                ))}
              </div>
              <dl className={adminStyles.facts}>
                <div>
                  <dt>Median wait</dt>
                  <dd>{summary.medianQueueWaitMs !== null ? formatDuration(summary.medianQueueWaitMs) : "—"}</dd>
                </div>
                <div>
                  <dt>Median grading time</dt>
                  <dd>{summary.medianDurationMs !== null ? formatDuration(summary.medianDurationMs) : "—"}</dd>
                </div>
                <div>
                  <dt>Oldest in queue</dt>
                  <dd>
                    {health?.oldestQueuedAt && today
                      ? formatDuration(nowMs - new Date(health.oldestQueuedAt).getTime())
                      : "—"}
                  </dd>
                </div>
              </dl>
            </div>
          )}
        </section>

        <section aria-label="Failing steps">
          <div className={styles.sectionHead}>
            <h2 className={styles.sectionTitle}>Failing steps</h2>
          </div>
          {loading ? (
            <DashboardTableSkeleton label="Loading…" rowClassName={adminStyles.failRow} />
          ) : !summary || summary.failingSteps.length === 0 ? (
            <p className={styles.emptyCard}>
              {summary ? "No steps had failed runs this week" : "Failing steps could not be loaded"}
            </p>
          ) : (
            <div className={`${styles.table} ${reveal}`}>
              <div className={`${styles.row} ${adminStyles.failRow} ${styles.rowHead}`}>
                <span>Step</span>
                <span>Failed</span>
                <span>Most common error</span>
              </div>
              {summary.failingSteps.map((step) => (
                <AppLink
                  key={step.stepId}
                  href={`${RUNS_HREF}?range=7d&status=ERROR&stepId=${step.stepId}`}
                  className={`${styles.row} ${adminStyles.failRow}`}
                >
                  <span className={styles.rowMain}>
                    <span className={styles.rowTitle}>
                      {step.assignmentTitle} · Step {step.stepOrder}
                    </span>
                    <span className={styles.rowSub}>{step.courseTitle}</span>
                  </span>
                  <span className={adminStyles.failRate}>
                    {step.failedRuns} of {step.totalRuns}
                    <span className={styles.rowSub}>{Math.round(percent(step.failedRuns, step.totalRuns))}%</span>
                  </span>
                  <TruncatedText className={adminStyles.clip} focusable={false}>
                    {step.topError ?? "—"}
                  </TruncatedText>
                </AppLink>
              ))}
            </div>
          )}
        </section>

        <section aria-label="Recent errors and warnings">
          <div className={styles.sectionHead}>
            <h2 className={styles.sectionTitle}>Recent errors and warnings</h2>
            <AppLink href={`${LOGS_HREF}?tab=logs`} className={styles.textLink}>
              View logs →
            </AppLink>
          </div>
          {loading ? (
            <DashboardTableSkeleton label="Loading logs…" rowClassName={adminStyles.logRow} leadingPill />
          ) : !recentLogs || recentLogs.length === 0 ? (
            <p className={styles.emptyCard}>{recentLogs ? "Nothing logged recently" : "Logs could not be loaded"}</p>
          ) : (
            <div className={`${styles.table} ${reveal}`}>
              {recentLogs.map((log) => (
                <div key={log.id} className={`${styles.row} ${adminStyles.logRow}`}>
                  <span>
                    <LogLevelPill level={log.level} />
                  </span>
                  <span className={styles.rowMain}>
                    <TruncatedText className={`${styles.rowTitle} ${adminStyles.clip}`}>{log.message}</TruncatedText>
                    <span className={styles.rowSub}>
                      {LOG_SOURCE_LABELS[log.source]}
                      {log.context ? ` · ${log.context}` : ""}
                    </span>
                  </span>
                  <span className={`${styles.rowSub} ${styles.dueCell}`}>
                    {today ? formatRelativeTime(log.createdAt, nowMs) : ""}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <div className={styles.rail}>
        <section className={styles.railCard} aria-label="Jobs">
          <div className={styles.cardHead}>
            <h2 className={styles.railTitle}>Jobs</h2>
          </div>
          {loading && <RailRowSkeletons label="Loading jobs…" count={9} subLines={2} hasPill />}
          {!loading && !jobs?.length && (
            <p className={styles.railMeta}>{jobs ? "No jobs" : "Jobs could not be loaded"}</p>
          )}
          {jobs?.map((job) => (
            <AppLink key={job.key} href={`${JOBS_HREF}/${job.key}`} className={styles.configRow}>
              <span className={styles.rowMain}>
                <span className={adminStyles.railRowTitle}>{job.name}</span>
                <span className={styles.rowSub}>
                  {job.runningSince
                    ? "Running now"
                    : job.enabled
                      ? `${jobScheduleLabel(job)} · next ${today ? formatUntil(job.nextRunAt, nowMs) : ""}`
                      : "Schedule off"}
                </span>
              </span>
              {job.lastRun && <JobStatusPill status={job.lastRun.status} />}
            </AppLink>
          ))}
          <AppLink href={JOBS_HREF} className={`${styles.textLink} ${styles.manageLink}`}>
            Manage jobs →
          </AppLink>
        </section>

        <section className={styles.railCard} aria-label="Platform settings">
          <div className={styles.cardHead}>
            <h2 className={styles.railTitle}>Platform settings</h2>
          </div>
          <dl className={adminStyles.settings}>
            <dt>Student grading slots</dt>
            <dd>{settingValue(limits?.gradingConcurrency)}</dd>
            <dt>Playground run slots</dt>
            <dd>{settingValue(limits?.sandboxConcurrency)}</dd>
            <dt>Container CPU cap</dt>
            <dd>{settingValue(limits && `${limits.graderCpuLimit} vCPU`)}</dd>
            <dt>Playground shells</dt>
            <dd>{settingValue(limits?.maxSandboxSessions)}</dd>
            <dt>Max grading time</dt>
            <dd>{settingValue(limits && `${limits.maxGraderTimeoutSeconds}s`)}</dd>
            <dt>Max grader memory</dt>
            <dd>{settingValue(limits && `${limits.maxGraderMemoryMb} MB`)}</dd>
            <dt>Max upload size</dt>
            <dd>{settingValue(limits && `${limits.maxUploadMb} MB`)}</dd>
            <dt>Max image build time</dt>
            <dd>{settingValue(limits && `${limits.maxBuildSeconds}s`)}</dd>
            <dt>Image build memory</dt>
            <dd>{settingValue(limits && `${limits.maxBuildMemoryMb} MB`)}</dd>
            <dt>Max grader image size</dt>
            <dd>{settingValue(limits && `${limits.maxImageMb} MB`)}</dd>
            <dt>Requests recorded</dt>
            <dd title={settings ? REQUEST_LOG_MODE_LABELS[settings.requestLogMode] : undefined}>
              {settingValue(settings && (settings.requestLogMode === "ALL" ? "Every request" : "Failed only"))}
            </dd>
            <dt>Log retention</dt>
            <dd>{settingValue(settings && plural(settings.logRetentionDays, "day"))}</dd>
          </dl>
          <AppLink href={CONFIGS_HREF} className={`${styles.textLink} ${styles.manageLink}`}>
            Change limits →
          </AppLink>
          <AppLink href={LOGS_HREF} className={`${styles.textLink} ${adminStyles.secondLink}`}>
            Change log settings →
          </AppLink>
        </section>

        <section className={styles.railCard} aria-label="Shortcuts">
          <div className={styles.cardHead}>
            <h2 className={styles.railTitle}>Shortcuts</h2>
          </div>
          {[
            { href: USERS_HREF, title: "Users", detail: userCounts ? plural(userCounts.all, "account") : "Manage accounts", isCount: true },
            {
              href: CONFIGS_HREF,
              title: "Grader configs",
              detail: configCount !== null ? plural(configCount, "config") : "Autograder environments",
              isCount: true,
            },
            { href: LOGS_HREF, title: "Logs", detail: "Requests, errors, and warnings", isCount: false },
            { href: PERFORMANCE_HREF, title: "Performance", detail: "Response times and server load", isCount: false },
            { href: RUNS_HREF, title: "Grading runs", detail: "Autograding across all courses", isCount: false },
          ].map((link) => (
            <AppLink key={link.href} href={link.href} className={styles.configRow}>
              <span className={styles.rowMain}>
                <span className={adminStyles.railRowTitle}>{link.title}</span>
                <span className={styles.rowSub}>
                  <LoadingText loading={loading && link.isCount} width="12ch">
                    {link.detail}
                  </LoadingText>
                </span>
              </span>
              <span className={styles.configChevron}>
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <polyline points="9 18 15 12 9 6" />
                </svg>
              </span>
            </AppLink>
          ))}
        </section>
      </div>
    </div>
  );
}
