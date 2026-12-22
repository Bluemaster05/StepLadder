'use client';

import configStyles from '@/app/components/grader-configs/grader-configs.module.css';
import type { TestEmailState } from './types';
import styles from './admin-email.module.css';

/** Sends one email right away with the saved settings, and shows the server's answer. */
export function TestEmailPanel({ test }: { test: TestEmailState }) {
  return (
    <section className={`${configStyles.panel} ${configStyles.section}`} aria-labelledby="test-title">
      <h2 id="test-title" className={configStyles.sectionTitle}>
        Send a test email
      </h2>
      <form
        className={styles.testForm}
        onSubmit={(e) => {
          e.preventDefault();
          test.onSend();
        }}
      >
        <label className={configStyles.field}>
          <span className={configStyles.label}>To</span>
          <input
            className={configStyles.input}
            type="email"
            value={test.to}
            onChange={(e) => test.setTo(e.target.value)}
            maxLength={255}
            required
          />
        </label>
        <button type="submit" className={configStyles.button} disabled={test.sending}>
          {test.sending ? 'Sending...' : 'Send test email'}
        </button>
      </form>
      {test.result && (
        <p className={test.result.ok ? styles.success : styles.failure} role={test.result.ok ? 'status' : 'alert'}>
          {test.result.message}
        </p>
      )}
    </section>
  );
}
