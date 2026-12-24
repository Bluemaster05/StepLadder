'use client';

import { useState } from 'react';
import Link from 'next/link';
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

export interface AgentAccessViewProps {
  info: AgentAccessInfoDto | null;
  loading: boolean;
  loadError: string | null;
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
  revokeError: string | null;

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
      <Link href={props.playgroundHref} className={configStyles.backLink}>
        <span aria-hidden="true">←</span> Playground
      </Link>

      <div className={configStyles.titleWrapper}>
        <div className={configStyles.titleRow}>
          <h1 className={configStyles.title}>Coding agents</h1>
          <div className={configStyles.titleLine} aria-hidden="true" />
        </div>
        <p className={configStyles.subtitle}>
          Let your AI coding agent (Claude Code, Copilot, Cursor, or any MCP client) build and test graders in
          your playground: change a lab&apos;s settings, upload the grader, run samples, and look inside the
          container. It can&apos;t see your courses, students or submissions, and putting a grader on an
          assignment stays up to you.
        </p>
      </div>

      {props.loadError && (
        <div className={`${configStyles.callout} ${configStyles.calloutWarning}`} role="alert">
          {props.loadError}
        </div>
      )}
      {info && !info.enabled && (
        <div className={`${configStyles.callout} ${configStyles.calloutWarning}`} role="status">
          An admin has turned agent access off. Tokens can still be made and revoked, but agents can&apos;t use
          them until it&apos;s back on.
        </div>
      )}

      <section className={`${configStyles.panel} ${configStyles.section}`} aria-labelledby="tokens-title">
        <h2 id="tokens-title" className={configStyles.sectionTitle}>
          1. Make an access token
        </h2>
        <p className={configStyles.notice}>
          A token lets an agent act as you in the playground. Make one per agent or computer, so you can revoke
          one without the others.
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
            {props.creating ? 'Making...' : 'Make token'}
          </button>
        </form>
        {props.createError && (
          <p className={configStyles.hint} role="alert">
            {props.createError}
          </p>
        )}

        {props.created && (
          <div className={`${configStyles.callout} ${styles.created}`} role="status">
            <p className={configStyles.calloutTitle}>Copy your token now: you won&apos;t see it again</p>
            <div className={styles.tokenRow}>
              <code className={`${configStyles.codeBlock} ${styles.tokenValue}`}>{props.created.token}</code>
              {copyButton('token', props.created.token)}
            </div>
            <p className={configStyles.notice}>
              Set it as <code className={configStyles.mono}>{TOKEN_ENV}</code> where your agent runs, e.g.{' '}
              <code className={configStyles.mono}>export {TOKEN_ENV}=…</code> (macOS, Linux) or{' '}
              <code className={configStyles.mono}>$env:{TOKEN_ENV} = &quot;…&quot;</code> (PowerShell). Keep it out
              of files you share or commit.
            </p>
            <button type="button" className={configStyles.button} onClick={props.onDismissCreated}>
              Done
            </button>
          </div>
        )}

        {props.revokeError && (
          <p className={configStyles.hint} role="alert">
            {props.revokeError}
          </p>
        )}
        {props.loading ? (
          <div className={`${configStyles.emptyState} ${styles.tokenEmpty}`}>Loading tokens...</div>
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
                      <span className={configStyles.mono}>{token.prefix}…</span> · made {formatDate(token.createdAt)}{' '}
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

      {info && (
        <section className={`${configStyles.panel} ${configStyles.section}`} aria-labelledby="connect-title">
          <h2 id="connect-title" className={configStyles.sectionTitle}>
            2. Connect your agent
          </h2>
          <p className={configStyles.notice}>
            The MCP server is <code className={configStyles.mono}>{info.mcpUrl}</code>. The starter kit below has
            these settings already; or add them yourself:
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
          A folder for one lab to open in your agent: instructions for Claude Code, Copilot and others (AGENTS.md),
          MCP settings that read the token from <code className={configStyles.mono}>{TOKEN_ENV}</code>, the
          lab&apos;s details, and an example grader that follows its settings.
        </p>
        {props.labs.length === 0 ? (
          <div className={configStyles.emptyState}>
            Make a lab in the <Link href={props.playgroundHref}>playground</Link> first.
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
            'Then ask your agent something like: "Read AGENTS.md, build a grader for this lab that runs the student\'s code against tests with partial credit, add samples, and make sure they all score as expected."'
          }
        </p>
      </section>
    </div>
  );
}
