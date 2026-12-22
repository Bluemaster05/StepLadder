'use client';

import { useState } from 'react';
import configStyles from '@/app/components/grader-configs/grader-configs.module.css';
import { EMAIL_GROUPS, GROUP_HINTS, type EmailTemplatePreviewDto } from './types';
import styles from './admin-email.module.css';

export interface EmailGalleryProps {
  templates: EmailTemplatePreviewDto[];
}

/** Every email the app sends: a list to pick from, and a preview of the picked one. */
export function EmailGallery({ templates }: EmailGalleryProps) {
  // UI-only: which email is shown, and as HTML or plain text
  const [selected, setSelected] = useState<string | null>(null);
  const [view, setView] = useState<'html' | 'text'>('html');
  const current = templates.find((t) => t.template === selected) ?? templates[0];

  return (
    <section className={`${configStyles.panel} ${configStyles.section}`} aria-labelledby="emails-title">
      <h2 id="emails-title" className={configStyles.sectionTitle}>
        Emails StepLadder sends
      </h2>
      <p className={configStyles.notice}>
        Previews use made-up names and links. Real emails fill in the person, course and link.
      </p>

      <div className={styles.gallery}>
        <nav className={styles.emailList} aria-label="Emails">
          {EMAIL_GROUPS.map((group) => {
            const inGroup = templates.filter((t) => t.group === group);
            if (inGroup.length === 0) return null;
            return (
              <div key={group} className={styles.emailGroup}>
                <p className={styles.groupLabel}>{group}</p>
                <p className={styles.groupHint}>{GROUP_HINTS[group]}</p>
                <ul className={styles.groupItems}>
                  {inGroup.map((t) => (
                    <li key={t.template}>
                      <button
                        type="button"
                        className={`${styles.emailItem} ${current?.template === t.template ? styles.emailItemActive : ''}`}
                        aria-current={current?.template === t.template ? 'true' : undefined}
                        onClick={() => setSelected(t.template)}
                      >
                        {t.name}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </nav>

        {current && (
          <div className={styles.preview}>
            <dl className={styles.meta}>
              <div className={styles.metaRow}>
                <dt>Sent to</dt>
                <dd>{current.sentTo}</dd>
              </div>
              <div className={styles.metaRow}>
                <dt>When</dt>
                <dd>{current.sentWhen}</dd>
              </div>
              <div className={styles.metaRow}>
                <dt>Turn off</dt>
                <dd>{current.canTurnOff ? 'Yes, on their Settings page' : 'No, always sent'}</dd>
              </div>
            </dl>

            <div className={styles.mailFrame}>
              <div className={styles.mailHeader}>
                <p className={styles.subject}>{current.subject}</p>
                <div className={styles.viewToggle} role="group" aria-label="Show as">
                  <button
                    type="button"
                    className={view === 'html' ? styles.viewActive : ''}
                    aria-pressed={view === 'html'}
                    onClick={() => setView('html')}
                  >
                    Email
                  </button>
                  <button
                    type="button"
                    className={view === 'text' ? styles.viewActive : ''}
                    aria-pressed={view === 'text'}
                    onClick={() => setView('text')}
                  >
                    Plain text
                  </button>
                </div>
              </div>
              {view === 'html' ? (
                // sandbox with no permissions: the preview can't run scripts or navigate the page
                <iframe
                  key={current.template}
                  title={`Preview of ${current.name}`}
                  className={styles.mailBody}
                  sandbox=""
                  srcDoc={current.html}
                />
              ) : (
                <pre className={styles.mailText}>{current.text}</pre>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
