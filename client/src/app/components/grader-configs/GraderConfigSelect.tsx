import Link from 'next/link';
import type { GraderConfigOption } from './types';
import styles from './grader-configs.module.css';

export interface GraderConfigSelectProps {
  id: string;
  /** null means the app default. */
  value: number | null;
  options: GraderConfigOption[];
  onChange: (configId: number | null) => void;
  /** The surrounding form's select style, so the dropdown matches it. */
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
      <select
        id={id}
        className={selectClassName}
        value={value ?? ''}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}
      >
        <option value="">{defaultOption ? `${defaultOption.label} (app-wide)` : 'App default'}</option>
        {own.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
      </select>
      <Link href={manageHref} className={styles.manageLink} target="_blank">
        Manage grader configs
      </Link>
    </div>
  );
}
