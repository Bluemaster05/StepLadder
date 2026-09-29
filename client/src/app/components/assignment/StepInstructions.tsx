'use client';

import { RichTextViewer } from '@/app/components/rich-text';
import { HtmlViewer } from '@/app/components/html-viewer';
import { isTipTapJson, type StepDisplayItem } from './types';
import styles from '@/app/(app)/assignments/[id]/assignment.module.css';

export interface StepInstructionsProps {
  step: StepDisplayItem;
}

export function StepInstructions({ step }: StepInstructionsProps) {
  return (
    <div className={styles.instructionsWrapper}>
      <div className={styles.sectionHeaderRow}>
        <span className={styles.sectionHeaderText}>Instructions</span>
        <div className={styles.sectionHeaderDivider} />
      </div>
      {step.contentType === 'HTML' ||
        (!step.contentType && !isTipTapJson(step.step_html)) ? (
        <HtmlViewer
          html={step.step_html}
          fallbackText="Complete the instructions and submit your work below."
        />
      ) : (
        <RichTextViewer
          content={step.step_html}
          fallbackText="Complete the instructions and submit your work below."
        />
      )}
    </div>
  );
}
