'use client';

import { ConfigCardSkeletons } from '@/app/components/grader-configs/ConfigSkeletons';
import { Skeleton, SkeletonRegion } from '@/app/components/skeleton';
import { useState } from 'react';
import { AppLink } from '@/app/components/app-link';
import { SearchableSelect } from '@/app/components/searchable-select';
import configStyles from '@/app/components/grader-configs/grader-configs.module.css';
import {
  TOKEN_ENV,
  agentSetups,
  tokenState,
  type AgentAccessInfoDto,
  type CreatedApiTokenDto,
  type KitLabOption,
} from './types';
import styles from './agent-access.module.css';
import { LoadError } from '@/app/components/load-error';

export interface AgentAccessViewProps {
  info: AgentAccessInfoDto | null;
  loading: boolean;
  loadError: string | null;
  /** Loads it again; undefined when that would not help. */
  onRetry: (() => void) | undefined;
  playgroundHref: string;

  tokenName: string;
  onTokenNameChange: (name: string) => void;
  lifetimeDays: number;
  onLifetimeChange: (days: number) => void;
  onCreateToken: () => void;
  creating: boolean;
  createError: string | null;
  /** The token just made, shown once. */
  created: CreatedApiTokenDto | null;
  onDismissCreated: () => void;

  onRevoke: (tokenId: number) => void;
  revokingId: number | null;

  labs: KitLabOption[];
  kitLabId: number | null;
  onKitLabChange: (labId: number) => void;
  kitHref: string | null;

  /** Which copy button was used last, to say "Copied". */
  copiedKey: string | null;
  onCopy: (key: string, text: string) => void;
}

function formatDate(iso: string | null): string {
  return iso ? new Date(iso).toLocaleDateString(undefined, { dateStyle: 'medium' }) : 'never';
}

const STATE_LABEL = { active: 'Active', revoked: 'Revoked', expired: 'Expired' } as const;

/** Tokens, setup for each coding agent, and the starter kit. */
export function AgentAccessView(props: AgentAccessViewProps) {
  const { info } = props;
  // UI-only: which token is waiting for revoke confirmation
  const [confirmRevokeId, setConfirmRevokeId] = useState<number | null>(null);

  // Revoked and expired tokens are kept as a record, out of the way of the ones in use
  const [showInactive, setShowInactive] = useState(false);
  const tokens = info?.tokens ?? [];
  const inactiveTokens = tokens.filter((token) => tokenState(token) !== 'active');
  const shownTokens = [
    ...tokens.filter((token) => tokenState(token) === 'active'),
    ...(showInactive ? inactiveTokens : []),
  ];

  const copyButton = (key: string, text: string, label = 'Copy') => (
    <button type="button" className={configStyles.button} onClick={() => props.onCopy(key, text)}>
      {props.copiedKey === key ? 'Copied' : label}
    </button>
  );

  return (
    <div className={configStyles.container}>
      <AppLink href={props.playgroundHref} className={configStyles.backLink}>
        <span aria-hidden="true">←</span> Playground
      </AppLink>

      <div className={configStyles.titleWrapper}>
        <div className={configStyles.titleRow}>
          <h1 className={configStyles.title}>Coding agents</h1>
          <div className={configStyles.titleLine} aria-hidden="true" />
        </div>
        <p className={configStyles.subtitle}>
          Connect an MCP-compatible coding agent to build and test graders in your playground.
          Agents cannot access courses, students, or submissions.
        </p>
      </div>

      {info && !info.enabled && (
        <div className={`${configStyles.callout} ${configStyles.calloutWarning}`} role="status">
          Agent access is disabled by an administrator. You can still manage tokens, but agents
          cannot connect until access is re-enabled.
        </div>
      )}

      <section className={`${configStyles.panel} ${configStyles.section}`} aria-labelledby="tokens-title">
        <h2 id="tokens-title" className={configStyles.sectionTitle}>
          1. Create an access token
        </h2>
        <p className={configStyles.notice}>
          Create one token per agent or machine so you can revoke access individually.
        </p>
        <form
          className={styles.tokenForm}
          onSubmit={(e) => {
            e.preventDefault();
            props.onCreateToken();
          }}
        >
          <label className={configStyles.field}>
            <span className={configStyles.label}>Name</span>
            <input
              className={configStyles.input}
              value={props.tokenName}
              onChange={(e) => props.onTokenNameChange(e.target.value)}
              placeholder="e.g. Claude Code on my laptop"
              maxLength={100}
            />
          </label>
          <label className={configStyles.field}>
            <span className={configStyles.label}>Expires after</span>
            <select
              className={configStyles.select}
              value={props.lifetimeDays}
              onChange={(e) => props.onLifetimeChange(Number(e.target.value))}
            >
              {(info?.lifetimesDays ?? [30, 90, 365]).map((days) => (
                <option key={days} value={days}>
                  {days === 365 ? '1 year' : `${days} days`}
                </option>
              ))}
            </select>
          </label>
          <button
            type="submit"
            className={`${configStyles.button} ${configStyles.buttonPrimary}`}
            disabled={props.creating || !props.tokenName.trim()}
          >
            {props.creating ? 'Creating...' : 'Create token'}
          </button>
        </form>
        {props.createError && (
          <p className={styles.errorText} role="alert">
            {props.createError}
          </p>
        )}

        {props.created && (
          <div className={`${configStyles.callout} ${styles.created}`} role="status">
            <p className={configStyles.calloutTitle}>Copy this token now — it won&apos;t be shown again</p>
            <div className={styles.tokenRow}>
              <code className={`${configStyles.codeBlock} ${styles.tokenValue}`}>{props.created.token}</code>
              {copyButton('token', props.created.token)}
            </div>
            <p className={configStyles.notice}>
              Export it as <code className={configStyles.mono}>{TOKEN_ENV}</code> in your shell
              environment and do not commit it to version control.
            </p>
            <button type="button" className={configStyles.button} onClick={props.onDismissCreated}>
              Done
            </button>
          </div>
        )}

        {props.loading ? (
          <div className={styles.tokenEmpty}>
            <ConfigCardSkeletons label="Loading tokens..." count={1} buttons={['76px']} />
          </div>
        ) : props.loadError ? (
          <LoadError message={props.loadError} onRetry={props.onRetry} />
        ) : shownTokens.length === 0 ? (
          <div className={`${configStyles.emptyState} ${styles.tokenEmpty}`}>
            {inactiveTokens.length > 0 ? 'No active tokens.' : 'No tokens yet.'}
          </div>
        ) : (
          <ul className={styles.tokenList}>
            {shownTokens.map((token) => {
              const state = tokenState(token);
              return (
                <li key={token.id} className={configStyles.configCard}>
                  <div className={configStyles.configText}>
                    <span className={configStyles.configName}>
                      {token.name}
                      <span className={`${configStyles.tag} ${state === 'active' ? '' : configStyles.tagWarning}`}>
                        {STATE_LABEL[state]}
                      </span>
                    </span>
                    <span className={configStyles.configMeta}>
                      <span className={configStyles.mono}>{token.prefix}…</span> · Created {formatDate(token.createdAt)}{' '}
                      · {state === 'expired' ? 'expired' : 'expires'} {formatDate(token.expiresAt)} · last used{' '}
                      {formatDate(token.lastUsedAt)}
                    </span>
                  </div>
                  {state === 'active' && (
                    <div className={configStyles.configActions}>
                      {confirmRevokeId === token.id ? (
                        <>
                          <button
                            type="button"
                            className={`${configStyles.button} ${configStyles.buttonDanger}`}
                            onClick={() => {
                              setConfirmRevokeId(null);
                              props.onRevoke(token.id);
                            }}
                            disabled={props.revokingId === token.id}
                          >
                            Revoke
                          </button>
                          <button type="button" className={configStyles.button} onClick={() => setConfirmRevokeId(null)}>
                            Keep
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          className={configStyles.button}
                          onClick={() => setConfirmRevokeId(token.id)}
                          disabled={props.revokingId === token.id}
                        >
                          {props.revokingId === token.id ? 'Revoking...' : 'Revoke'}
                        </button>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {inactiveTokens.length > 0 && (
          <button
            type="button"
            className={`${configStyles.button} ${styles.tokenToggle}`}
            aria-expanded={showInactive}
            onClick={() => setShowInactive((shown) => !shown)}
          >
            {showInactive ? 'Hide' : 'Show'} {inactiveTokens.length} revoked or expired{' '}
            {inactiveTokens.length === 1 ? 'token' : 'tokens'}
          </button>
        )}
      </section>

      {props.loading && !info && (
        <SkeletonRegion label="Loading...">
          <div className={`${configStyles.panel} ${configStyles.section}`}>
            <p className={configStyles.sectionTitle}>2. Connect your agent</p>
            <p className={configStyles.notice}>
              <Skeleton width="min(64ch, 100%)" />
            </p>
            <div className={styles.setups}>
              {Array.from({ length: 4 }, (_, setup) => (
                <Skeleton key={setup} variant="block" width="100%" height="200px" />
              ))}
            </div>
          </div>
        </SkeletonRegion>
      )}
      {info && (
        <section className={`${configStyles.panel} ${configStyles.section}`} aria-labelledby="connect-title">
          <h2 id="connect-title" className={configStyles.sectionTitle}>
            2. Connect your agent
          </h2>
          <p className={configStyles.notice}>
            Endpoint: <code className={configStyles.mono}>{info.mcpUrl}</code>. Included in the
            starter kit below, or configure manually:
          </p>
          <div className={styles.setups}>
            {agentSetups(info.mcpUrl).map((setup) => (
              <div key={setup.key} className={styles.setup}>
                <div className={styles.setupHeader}>
                  <h3 className={styles.setupTitle}>{setup.title}</h3>
                  {copyButton(setup.key, setup.code)}
                </div>
                <p className={configStyles.notice}>{setup.where}</p>
                <pre className={configStyles.codeBlock}>{setup.code}</pre>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className={`${configStyles.panel} ${configStyles.section}`} aria-labelledby="kit-title">
        <h2 id="kit-title" className={configStyles.sectionTitle}>
          3. Download a starter kit
        </h2>
        <p className={configStyles.notice}>
          Downloads a ready-to-open lab folder containing AGENTS.md, MCP config (using{' '}
          <code className={configStyles.mono}>{TOKEN_ENV}</code>), lab metadata, and a starter
          grader.
        </p>
        {props.loading && props.labs.length === 0 ? (
          <Skeleton variant="block" width="100%" height="62px" />
        ) : props.labs.length === 0 ? (
          <div className={configStyles.emptyState}>
            Create a lab in the <AppLink href={props.playgroundHref}>playground</AppLink> first.
          </div>
        ) : (
          <div className={styles.kitRow}>
            <div className={configStyles.field}>
              <label htmlFor="kit-lab" className={configStyles.label}>
                Lab
              </label>
              <SearchableSelect
                id="kit-lab"
                inputClassName={configStyles.input}
                placeholder="Search labs"
                value={String(props.kitLabId ?? '')}
                options={props.labs.map((lab) => ({ value: String(lab.id), label: lab.name }))}
                emptyText="No labs match"
                onChange={(id) => props.onKitLabChange(Number(id))}
              />
            </div>
            {props.kitHref && (
              <a href={props.kitHref} className={`${configStyles.button} ${configStyles.buttonPrimary}`} download>
                Download kit
              </a>
            )}
          </div>
        )}
        <p className={configStyles.notice}>
          {
            'Example prompt: "Read AGENTS.md, write a grader with partial credit for this lab, add sample submissions, and verify their scores."'
          }
        </p>
      </section>
    </div>
  );
}
