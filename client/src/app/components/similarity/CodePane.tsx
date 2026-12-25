'use client';

import { useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react';
import { codeRows, type SimilarityFileComparisonDto } from './types';
import styles from './Similarity.module.css';

/** Matches `line-height` in .codeRow. Every row is this tall, so only the visible ones are drawn */
const ROW_PX = 20;
/** Rows drawn above and below what is visible */
const OVERSCAN = 20;
/** Before the pane has been measured */
const DEFAULT_HEIGHT_PX = 800;

export interface CodePaneHandle {
  /** Brings a match to the given distance from the top of the pane */
  showBlock: (block: number, offsetPx: number) => void;
}

export interface CodePaneProps {
  label: string;
  side: SimilarityFileComparisonDto['a'];
  activeBlock: number | null;
  /** A match was clicked, this far from the top of the pane */
  onSelectBlock: (block: number, offsetPx: number) => void;
  ref?: Ref<CodePaneHandle>;
}

/** One file with its matching lines marked. Fine with files of any length. */
export function CodePane({ label, side, activeBlock, onSelectBlock, ref }: CodePaneProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [height, setHeight] = useState(DEFAULT_HEIGHT_PX);
  const [openGaps, setOpenGaps] = useState<ReadonlySet<number>>(new Set());
  const rows = useMemo(() => codeRows(side, openGaps), [side, openGaps]);
  // The widest line sets the width, or it would jump as rows come and go
  const longest = useMemo(
    () => rows.reduce((max, row) => (row.kind === 'line' ? Math.max(max, row.text.length) : max), 0),
    [rows]
  );

  useImperativeHandle(
    ref,
    () => ({
      showBlock: (block, offsetPx) => {
        const index = rows.findIndex((row) => row.kind === 'line' && row.block === block && !row.isCommon);
        if (index >= 0) scrollRef.current?.scrollTo({ top: Math.max(0, index * ROW_PX - offsetPx) });
      },
    }),
    [rows]
  );

  useEffect(() => {
    const pane = scrollRef.current;
    if (!pane) return;
    const observer = new ResizeObserver(() => setHeight(pane.clientHeight || DEFAULT_HEIGHT_PX));
    observer.observe(pane);
    return () => observer.disconnect();
  }, []);

  const first = Math.max(0, Math.floor(scrollTop / ROW_PX) - OVERSCAN);
  const last = Math.min(rows.length, Math.ceil((scrollTop + height) / ROW_PX) + OVERSCAN);

  return (
    <div
      ref={scrollRef}
      className={styles.code}
      role="region"
      aria-label={label}
      tabIndex={0}
      onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
    >
      <div
        className={styles.codeRows}
        style={{ height: rows.length * ROW_PX, minWidth: `calc(${longest}ch + 72px)` }}
      >
        {rows.slice(first, last).map((row, i) => {
          const top = (first + i) * ROW_PX;
          if (row.kind === 'gap') {
            return (
              <button
                key={`gap-${row.start}`}
                type="button"
                className={styles.gapRow}
                style={{ top }}
                onClick={() => setOpenGaps((open) => new Set(open).add(row.start))}
              >
                Show {row.end - row.start + 1} lines
              </button>
            );
          }
          const { block, isCommon } = row;
          const isMatch = block !== null && !isCommon;
          return (
            <div
              key={row.number}
              className={`${styles.codeRow} ${isMatch ? styles.matchRow : ''} ${
                block !== null && isCommon ? styles.commonRow : ''
              } ${isMatch && block === activeBlock ? styles.activeRow : ''}`}
              style={{ top }}
              onClick={
                isMatch ? () => onSelectBlock(block, top - (scrollRef.current?.scrollTop ?? 0)) : undefined
              }
            >
              <span className={styles.lineNumber}>{row.number}</span>
              <span className={styles.lineText}>{row.text}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
