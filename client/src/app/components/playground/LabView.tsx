'use client';

import { ConfigPageSkeleton } from '@/app/components/grader-configs/ConfigSkeletons';
import type { ReactNode } from 'react';
import { AppLink } from '@/app/components/app-link';
import { LoadError } from '@/app/components/load-error';
import configStyles from '@/app/components/grader-configs/grader-configs.module.css';
import { LAB_VIEW_TABS, PLAYGROUND_PATH, type LabDto, type LabViewTab } from './types';
import { ScrollableTabList } from '@/app/components/scrollable-tabs';
import styles from './playground.module.css';

export interface LabViewProps {
  lab: LabDto | null;
  loading: boolean;
  loadError: string | null;
  /** Loads it again; undefined when that would not help. */
  onRetry: (() => void) | undefined;
  tab: LabViewTab;
  onTabChange: (tab: LabViewTab) => void;
  /** A dot on the Config tab: unsaved changes. */
  configDirty: boolean;
  /** A dot on the Shell tab: a shell is open. */
  shellOpen: boolean;
  /** A dot on the Runner tab: a run is going. */
  runnerActive: boolean;
  /** A dot on the Agent tab: a coding agent's call is going. */
  agentActive: boolean;
  /** The tabs. All stay mounted, so terminals and drafts survive switching. */
  config: ReactNode;
  shell: ReactNode;
  runner: ReactNode;
  agent: ReactNode;
  /** The Coding agents page, with this lab picked for the starter kit. */
  agentsHref: string;
  /** Messages that float over the page (Snackbar). */
  snackbar?: ReactNode;
  addSampleModal: ReactNode;
}

/** One lab: its name, then Config, Shell and Runner tabs. */
export function LabView(props: LabViewProps) {
  const { lab } = props;
  const back = (
    <AppLink href={PLAYGROUND_PATH} className={configStyles.backLink}>
      <span aria-hidden="true">←</span> All labs
    </AppLink>
  );

  if (!lab) {
    return (
      <div className={configStyles.container}>
        {back}
        {props.loading ? (
          <ConfigPageSkeleton label="Loading lab..." kind="fields" panels={[6]} />
        ) : (
          <LoadError message={props.loadError ?? 'This lab could not be found.'} onRetry={props.onRetry} />
        )}
      </div>
    );
  }

  const dots: Record<LabViewTab, { on: boolean; label: string }> = {
    config: { on: props.configDirty, label: 'unsaved changes' },
    shell: { on: props.shellOpen, label: 'a shell is open' },
    runner: { on: props.runnerActive, label: 'a run is going' },
    agent: { on: props.agentActive, label: 'your agent is working' },
  };

  return (
    <div className={configStyles.container}>
      {back}

      <div className={configStyles.titleWrapper}>
        <div className={configStyles.titleRow}>
          <h1 className={configStyles.title}>{lab.name}</h1>
          <div className={configStyles.titleLine} aria-hidden="true" />
          <AppLink href={props.agentsHref} className={styles.agentLink}>
            Work on it with a coding agent
          </AppLink>
        </div>
      </div>

      <ScrollableTabList className={styles.viewTabs} aria-label="Lab">
        {LAB_VIEW_TABS.map((tab) => (
          <button
            key={tab.key}
            type="button"
            role="tab"
            id={`lab-tab-${tab.key}`}
            aria-selected={props.tab === tab.key}
            aria-controls={`lab-panel-${tab.key}`}
            className={`${styles.viewTab} ${props.tab === tab.key ? styles.viewTabActive : ''}`}
            onClick={() => props.onTabChange(tab.key)}
          >
            {tab.label}
            {dots[tab.key].on && (
              <span className={styles.viewTabDot} role="img" aria-label={`(${dots[tab.key].label})`} />
            )}
          </button>
        ))}
      </ScrollableTabList>

      {LAB_VIEW_TABS.map((tab) => (
        <div
          key={tab.key}
          role="tabpanel"
          id={`lab-panel-${tab.key}`}
          aria-labelledby={`lab-tab-${tab.key}`}
          hidden={props.tab !== tab.key}
          className={styles.viewPanel}
        >
          {tab.key === 'config'
            ? props.config
            : tab.key === 'shell'
              ? props.shell
              : tab.key === 'runner'
                ? props.runner
                : props.agent}
        </div>
      ))}

      {props.snackbar}
      {props.addSampleModal}
    </div>
  );
}
