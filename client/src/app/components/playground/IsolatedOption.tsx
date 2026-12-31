'use client';

import configStyles from '@/app/components/grader-configs/grader-configs.module.css';

export interface IsolatedOptionProps {
  /** The lab keeps student code in its own container. */
  isolated: boolean;
  onChange: (isolated: boolean) => void;
  /** The last change is still being saved. */
  saving: boolean;
  className?: string;
}

/** The lab's choice between two containers and one. Shown wherever it changes what happens. */
export function IsolatedOption({ isolated, onChange, saving, className }: IsolatedOptionProps) {
  return (
    <label className={`${configStyles.checkboxOption} ${className ?? ''}`}>
      <input type="checkbox" checked={isolated} onChange={(e) => onChange(e.target.checked)} disabled={saving} />
      Run student code in its own container
    </label>
  );
}
