import { formatBytes } from '@/app/components/storage/types';
import { labHref } from '@/app/components/playground/types';
import type {
  TransferExportSummaryDto,
  TransferImportResultDto,
  TransferOptionsDto,
} from '@/lib/api/transfer.api';

export type TransferGroupKey = 'courseIds' | 'labIds' | 'configIds';

export interface TransferItem {
  id: number;
  label: string;
  details: string;
}

/** One kind of thing that can be exported, with its checkboxes. */
export interface TransferGroup {
  key: TransferGroupKey;
  title: string;
  empty: string;
  items: TransferItem[];
}

export interface ExportNotice {
  text: string;
  warnings: string[];
}

export interface ImportedItem {
  key: string;
  label: string;
  details: string;
  href: string;
}

export interface ImportOutcome {
  items: ImportedItem[];
  warnings: string[];
}

const BYTES_PER_MB = 1024 * 1024;

export function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`;
}

export function toTransferGroups(options: TransferOptionsDto): TransferGroup[] {
  return [
    {
      key: 'courseIds',
      title: 'Courses',
      empty: 'You have no courses.',
      items: options.courses.map((course) => ({
        id: course.id,
        label: course.title,
        details: [
          course.semester && course.year ? `${course.semester} ${course.year}` : '',
          plural(course.assignmentCount, 'assignment'),
          course.archived ? 'Archived' : '',
        ]
          .filter(Boolean)
          .join(' · '),
      })),
    },
    {
      key: 'labIds',
      title: 'Playground labs',
      empty: 'You have no labs.',
      items: options.labs.map((lab) => ({
        id: lab.id,
        label: lab.name,
        details: plural(lab.sampleCount, 'sample'),
      })),
    },
    {
      key: 'configIds',
      title: 'Grader configs',
      empty: 'You have no grader configs of your own.',
      items: options.configs.map((config) => ({ id: config.id, label: config.name, details: '' })),
    },
  ];
}

/** What to say once a download has started. */
export function toExportNotice(summary: TransferExportSummaryDto, maxImportMb: number): ExportNotice {
  const size = formatBytes(summary.bytes);
  const tooLarge = summary.bytes > maxImportMb * BYTES_PER_MB;
  return {
    text: `Downloading "${summary.fileName}" (up to ${size}).`,
    warnings: [
      ...(tooLarge
        ? [
            `This server only imports files up to ${maxImportMb} MB, and the one you're moving to may be the same. If it refuses this file, export fewer courses and labs at a time.`,
          ]
        : []),
      ...summary.warnings,
    ],
  };
}

export function toImportOutcome(result: TransferImportResultDto): ImportOutcome {
  return {
    items: [
      ...result.courses.map((course) => ({
        key: `course-${course.id}`,
        label: course.title,
        details: `Course · ${plural(course.assignmentCount, 'assignment')}, ${plural(course.stepCount, 'step')}`,
        href: `/teacher/courses/${course.id}`,
      })),
      ...result.labs.map((lab) => ({
        key: `lab-${lab.id}`,
        label: lab.name,
        details: 'Playground lab',
        href: labHref(lab.id),
      })),
      ...result.configs.map((config) => ({
        key: `config-${config.id}`,
        label: config.name,
        details: config.reused ? 'Grader config · you already had it' : 'Grader config',
        href: `/teacher/grader-configs/${config.id}`,
      })),
    ],
    warnings: result.warnings,
  };
}
