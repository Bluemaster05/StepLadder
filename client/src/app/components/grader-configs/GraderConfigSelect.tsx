import Link from 'next/link';
import { SearchableSelect } from '@/app/components/searchable-select';
import type { GraderConfigOption } from './types';
import styles from './grader-configs.module.css';

export interface GraderConfigSelectProps {
  id: string;
  /** null means the app default. */
  value: number | null;
  options: GraderConfigOption[];
  onChange: (configId: number | null) => void;
  /** The surrounding form's field style, so the dropdown matches it. */
  selectClassName?: string;
  manageHref: string;
  disabled?: boolean;
}

/** Choose the grading environment for an autograded step. */
export function GraderConfigSelect({
  id,
  value,
  options,
  onChange,
  selectClassName,
  manageHref,
  disabled = false,
}: GraderConfigSelectProps) {
  const defaultOption = options.find((o) => o.isSystemDefault);
  const own = options.filter((o) => !o.isSystemDefault);

  return (
    <div className={styles.selectWrapper}>
      <SearchableSelect
        id={id}
        inputClassName={selectClassName}
        placeholder="Search configs"
        value={String(value ?? '')}
        allOption={{ value: '', label: defaultOption ? `${defaultOption.label} (app-wide)` : 'App default' }}
        options={own.map((o) => ({ value: String(o.id), label: o.label }))}
        emptyText="No configs match"
        disabled={disabled}
        onChange={(next) => onChange(next ? Number(next) : null)}
      />
      <Link href={manageHref} className={styles.manageLink} target="_blank">
        Manage grader configs
      </Link>
    </div>
  );
}
