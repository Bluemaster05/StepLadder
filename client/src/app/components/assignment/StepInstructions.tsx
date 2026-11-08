'use client';

import { RichTextViewer } from '@/app/components/rich-text';
import { HtmlViewer } from '@/app/components/html-viewer';
import type { StepDisplayItem } from './types';
import styles from './AssignmentPage.module.css';

export interface StepInstructionsProps {
  step: StepDisplayItem;
  label?: string;
}

export function StepInstructions({ step, label = 'Instructions' }: StepInstructionsProps) {
  return (
    <div className={styles.instructions}>
      <p className={styles.bodyLabel}>{label}</p>
      {step.contentType === 'HTML' ? (
        <HtmlViewer
          html={step.step_html}
          fallbackText="Complete the instructions and submit your work below."
        />
      ) : (
        <RichTextViewer
          content={step.step_rich_text}
          fallbackText="Complete the instructions and submit your work below."
        />
      )}
    </div>
  );
}
