'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import styles from './ScrollableTabList.module.css';

export interface ScrollableTabListProps {
  /** The tab buttons (role="tab"). The one with aria-selected="true" is kept in view. */
  children: ReactNode;
  /** The tab bar's own look: border, padding, gap. Applied to the outer strip. */
  className?: string;
  'aria-label': string;
}

/**
 * A role="tablist" that scrolls sideways when its tabs don't fit, with arrow buttons at either
 * end to reach the hidden ones. The arrows show only while something is cut off, and the
 * selected tab is scrolled into view whenever it changes.
 */
export function ScrollableTabList({ children, className, 'aria-label': ariaLabel }: ScrollableTabListProps) {
  const listRef = useRef<HTMLDivElement>(null);
  const [overflow, setOverflow] = useState({ left: false, right: false });

  // Bring the selected tab fully into view, without scrolling the page
  const revealSelected = useCallback(() => {
    const list = listRef.current;
    const selected = list?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
    if (!list || !selected) return;
    // The list is the offset parent, so offsetLeft counts from its start
    const start = selected.offsetLeft;
    const end = start + selected.offsetWidth;
    if (start < list.scrollLeft) list.scrollTo({ left: start, behavior: 'smooth' });
    else if (end > list.scrollLeft + list.clientWidth) {
      list.scrollTo({ left: end - list.clientWidth, behavior: 'smooth' });
    }
  }, []);

  const measure = useCallback(() => {
    const list = listRef.current;
    if (!list) return;
    // A pixel of slack for fractional widths
    const left = list.scrollLeft > 1;
    const right = list.scrollLeft + list.clientWidth < list.scrollWidth - 1;
    setOverflow((prev) => (prev.left === left && prev.right === right ? prev : { left, right }));
  }, []);

  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    let width = list.clientWidth;
    const observer = new ResizeObserver(() => {
      measure();
      // A narrower strip can push the selected tab out of view; a tab growing (a badge) can't
      if (list.clientWidth !== width) {
        width = list.clientWidth;
        revealSelected();
      }
    });
    observer.observe(list);
    for (const child of Array.from(list.children)) observer.observe(child);
    list.addEventListener('scroll', measure, { passive: true });
    return () => {
      observer.disconnect();
      list.removeEventListener('scroll', measure);
    };
  }, [measure, revealSelected]);

  // After every render: tabs may have changed, and a newly selected tab is brought into view.
  // Only on a change of selection, so scrolling away with the arrows isn't undone by re-renders.
  const selectedRef = useRef<Element | null>(null);
  useEffect(() => {
    measure();
    const selected = listRef.current?.querySelector('[role="tab"][aria-selected="true"]') ?? null;
    if (selected !== selectedRef.current) {
      selectedRef.current = selected;
      revealSelected();
    }
  });

  const scrollBy = (direction: -1 | 1) => {
    const list = listRef.current;
    if (list) list.scrollBy({ left: direction * list.clientWidth * 0.7, behavior: 'smooth' });
  };

  const scrollable = overflow.left || overflow.right;
  const arrow = (direction: -1 | 1) => (
    <button
      type="button"
      className={styles.arrow}
      onClick={() => scrollBy(direction)}
      disabled={direction === -1 ? !overflow.left : !overflow.right}
      // Keyboard users move between tabs with the arrow keys; these are for pointers
      tabIndex={-1}
      aria-hidden="true"
    >
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <polyline points={direction === -1 ? '15 18 9 12 15 6' : '9 18 15 12 9 6'} />
      </svg>
    </button>
  );

  return (
    <div className={`${styles.strip} ${className ?? ''}`}>
      {scrollable && arrow(-1)}
      <div ref={listRef} className={styles.list} role="tablist" aria-label={ariaLabel}>
        {children}
      </div>
      {scrollable && arrow(1)}
    </div>
  );
}
