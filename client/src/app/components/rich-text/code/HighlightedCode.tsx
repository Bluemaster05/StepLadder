'use client';

import { Fragment, useSyncExternalStore } from 'react';
import { subscribe, tokensFor } from './highlighter';

/** Code as colored spans; plain until its colors have loaded. */
export function HighlightedCode({ code, language }: { code: string; language: string }) {
  const lines = useSyncExternalStore(
    subscribe,
    () => tokensFor(code, language),
    () => null
  );
  if (!lines) return code;
  return lines.map((line, index) => (
    <Fragment key={index}>
      {index > 0 && '\n'}
      {line.map((token, tokenIndex) => (
        <span key={tokenIndex} style={{ color: token.color }}>
          {token.content}
        </span>
      ))}
    </Fragment>
  ));
}
