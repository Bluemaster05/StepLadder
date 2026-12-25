'use client';

// COPY-AUDIT: claude-opus (every string in this file)

import { useState } from 'react';
import Link from 'next/link';
import type { StudentFlag } from '@/lib/api/analytics.api';
import { Pager, usePagedList } from '@/app/components/pager';
import { formatUserName } from '@/lib/userName';
import { Choice, FlagChips } from './AnalyticsParts';
import { FLAG_LABEL, TEXT } from './copy';
import { formatMinutes, formatPercent, heatStyle, needsAttention } from './types';
import styles from './analytics.module.css';

const PAGE_SIZE = 25;

export type MatrixMetric = 'grade' | 'attempts' | 'minutes';

export interface MatrixCell {
  percent: number | null;
  minutes: number | null;
  attempts?: number;
  /** Shown when there is no number, e.g. "Not opened" */
  stateLabel: string;
  isUntouched: boolean;
}

export interface MatrixStudent {
  id: number;
  firstName: string;
  lastName: string;
  email: string;
  percent: number | null;
  minutes: number | null;
  attempts?: number;
  /** Percentage points up or down */
  trend?: number | null;
  flags: StudentFlag[];
  cells: MatrixCell[];
}

export interface StudentMatrixProps {
  title: string;
  students: MatrixStudent[];
  columns: { id: number; short: string; label: string; href?: string }[];
  metrics: MatrixMetric[];
  studentHref: (studentId: number) => string;
  /** Starts with only the students who need attention */
  initialFlagged?: boolean;
}

type SortKey = 'name' | 'percent' | 'minutes' | 'attempts' | 'trend' | 'flags';

// COPY-AUDIT: claude-opus
const METRIC_LABEL: Record<MatrixMetric, string> = { grade: 'Grade', attempts: 'Attempts', minutes: 'Time' };

const valueOf = (cell: MatrixCell, metric: MatrixMetric): number | null =>
  metric === 'grade' ? cell.percent : metric === 'minutes' ? cell.minutes : cell.attempts || null;

const show = (value: number | null, metric: MatrixMetric): string =>
  metric === 'grade' ? formatPercent(value) : metric === 'minutes' ? formatMinutes(value) : String(value ?? '—');

/** Higher is darker. Time and attempts are colored against the most in the same column. */
function heatOf(value: number, metric: MatrixMetric, columnMax: number): number {
  const part = metric === 'grade' ? value / 100 : value / Math.max(1, columnMax);
  return 8 + 62 * Math.min(1, Math.max(0, part));
}

const compareNullable = (a: number | null | undefined, b: number | null | undefined): number =>
  (a ?? -Infinity) === (b ?? -Infinity) ? 0 : (a ?? -Infinity) < (b ?? -Infinity) ? -1 : 1;

const FLAGS: StudentFlag[] = ['STUCK', 'NOT_STARTED', 'INACTIVE', 'LOW_GRADE', 'LATE'];

/** Every student against every step (or assignment), colored by the chosen number. */
export function StudentMatrix({
  title,
  students,
  columns,
  metrics,
  studentHref,
  initialFlagged = false,
}: StudentMatrixProps) {
  const [metric, setMetric] = useState<MatrixMetric>(metrics[0]);
  const [search, setSearch] = useState('');
  const [flag, setFlag] = useState<StudentFlag | 'ANY' | 'ALL'>(initialFlagged ? 'ANY' : 'ALL');
  const [sort, setSort] = useState<{ key: SortKey; isDown: boolean }>({ key: 'name', isDown: false });

  const query = search.trim().toLowerCase();
  const compare = (a: MatrixStudent, b: MatrixStudent): number => {
    if (sort.key === 'name') {
      return `${a.lastName} ${a.firstName}`.localeCompare(`${b.lastName} ${b.firstName}`);
    }
    if (sort.key === 'flags') return a.flags.length - b.flags.length;
    return compareNullable(a[sort.key], b[sort.key]);
  };
  const visible = students
    .filter(
      (s) =>
        (flag === 'ALL' || (flag === 'ANY' ? needsAttention(s.flags) : s.flags.includes(flag))) &&
        (!query || `${formatUserName(s)} ${s.email}`.toLowerCase().includes(query))
    )
    .sort((a, b) => (sort.isDown ? -compare(a, b) : compare(a, b)));
  const { pageItems, pager, listRef } = usePagedList(visible, {
    pageSize: PAGE_SIZE,
    resetKey: `${query} ${flag} ${sort.key} ${sort.isDown}`,
  });

  const columnMax = columns.map((_, i) => Math.max(0, ...students.map((s) => valueOf(s.cells[i], metric) ?? 0)));
  const usedFlags = FLAGS.filter((f) => students.some((s) => s.flags.includes(f)));
  const hasTrend = students.some((s) => s.trend !== undefined);

  const sortHead = (key: SortKey, label: string, className?: string) => (
    <th scope="col" className={className} aria-sort={sort.key === key ? (sort.isDown ? 'descending' : 'ascending') : 'none'}>
      <button
        type="button"
        className={`${styles.sortButton} ${sort.key === key ? styles.sorted : ''}`}
        onClick={() =>
          setSort((prev) => ({ key, isDown: prev.key === key ? !prev.isDown : key !== 'name' }))
        }
      >
        {label}
        <span aria-hidden="true">{sort.key === key ? (sort.isDown ? '↓' : '↑') : ''}</span>
      </button>
    </th>
  );

  return (
    <section className={styles.tableCard} aria-label={title}>
      <div className={styles.tableHead}>
        <h2 className={styles.cardTitle}>{title}</h2>
        {metrics.length > 1 && (
          // COPY-AUDIT: claude-opus
          <Choice
            label="Color by"
            options={metrics.map((key) => ({ key, label: METRIC_LABEL[key] }))}
            value={metric}
            onChange={setMetric}
          />
        )}
      </div>
      <div className={styles.filters}>
        {/* COPY-AUDIT: claude-opus */}
        <input
          type="search"
          className={styles.search}
          placeholder="Search by name or email"
          aria-label="Search students"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        {usedFlags.length > 0 && (
          <Choice
            label="Filter students"
            options={[
              { key: 'ALL', label: 'All' },
              { key: 'ANY', label: TEXT.needAttention },
              ...usedFlags.map((key) => ({ key, label: FLAG_LABEL[key] })),
            ]}
            value={flag}
            onChange={setFlag}
          />
        )}
      </div>
      {visible.length === 0 ? (
        <p className={styles.tableEmpty}>{students.length === 0 ? TEXT.noStudents : TEXT.noMatches}</p>
      ) : (
        <div className={styles.tableScroll} ref={listRef}>
          <table className={styles.matrix}>
            <thead>
              <tr>
                {/* COPY-AUDIT: claude-opus */}
                {sortHead('name', 'Student')}
                {sortHead('percent', 'Grade')}
                {hasTrend && sortHead('trend', 'Trend')}
                {metrics.includes('attempts') && sortHead('attempts', 'Attempts', styles.wideOnly)}
                {sortHead('minutes', 'Time', styles.wideOnly)}
                {columns.map((column) => (
                  <th key={column.id} scope="col" className={styles.matrixColumn} title={column.label}>
                    {column.href ? <Link href={column.href}>{column.short}</Link> : column.short}
                  </th>
                ))}
                {sortHead('flags', 'Flags')}
              </tr>
            </thead>
            <tbody>
              {pageItems.map((student) => (
                <tr key={student.id}>
                  <th scope="row">
                    <Link href={studentHref(student.id)} className={styles.nameLink}>
                      {formatUserName(student, 'Student')}
                    </Link>
                  </th>
                  <td>{formatPercent(student.percent)}</td>
                  {hasTrend && (
                    <td>
                      {student.trend == null
                        ? '—'
                        : `${student.trend > 0 ? '+' : student.trend < 0 ? '−' : ''}${Math.abs(Math.round(student.trend))}`}
                    </td>
                  )}
                  {metrics.includes('attempts') && <td className={styles.wideOnly}>{student.attempts || '—'}</td>}
                  <td className={styles.wideOnly}>{formatMinutes(student.minutes)}</td>
                  {student.cells.map((cell, i) => {
                    const value = valueOf(cell, metric);
                    return (
                      <td key={columns[i].id} className={styles.cell}>
                        <span
                          className={value === null ? (cell.isUntouched ? styles.cellNone : styles.cellOpen) : styles.cellHeat}
                          style={value === null ? undefined : heatStyle(heatOf(value, metric, columnMax[i]))}
                          title={`${columns[i].label}: ${cell.stateLabel}`}
                        >
                          {value === null ? (cell.isUntouched ? '' : '·') : show(value, metric)}
                        </span>
                      </td>
                    );
                  })}
                  <td>
                    <FlagChips flags={student.flags} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pager {...pager} label="Student pages" />
    </section>
  );
}
