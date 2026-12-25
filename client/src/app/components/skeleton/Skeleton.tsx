import type { CSSProperties, ReactNode } from 'react';
import styles from './skeleton.module.css';

export interface SkeletonProps {
  /** Any CSS width. `ch` follows the text it stands in for, e.g. "12ch". */
  width?: string;
  /** Only for shapes; a line of text takes its height from the element around it. */
  height?: string;
  /** "text" is one line of text. The others are shapes: an image or button, a tag, an avatar. */
  variant?: 'text' | 'block' | 'pill' | 'circle';
  className?: string;
}

const SHAPE_CLASS = { block: styles.block, pill: styles.pill, circle: styles.circle };

/** An animated placeholder for something that is still loading. */
export function Skeleton({ width = '100%', height, variant = 'text', className = '' }: SkeletonProps) {
  if (variant === 'text') {
    return (
      <span className={`${styles.text} ${className}`} style={{ width }} aria-hidden="true">
        <span className={styles.bar} />
      </span>
    );
  }
  return (
    <span
      className={`${styles.bar} ${SHAPE_CLASS[variant]} ${className}`}
      style={{ width, height: height ?? width }}
      aria-hidden="true"
    />
  );
}

export interface LoadingTextProps {
  loading: boolean;
  /** About as wide as the text will be */
  width?: string;
  children: ReactNode;
}

/** Text or a number that isn't known yet: a skeleton while loading, then the value fades in. */
export function LoadingText({ loading, width = '3ch', children }: LoadingTextProps) {
  return loading ? <Skeleton width={width} /> : <span className={styles.reveal}>{children}</span>;
}

export interface SkeletonRegionProps {
  /** Read out by screen readers in place of the skeletons, e.g. "Loading roster…" */
  label: string;
  children: ReactNode;
}

/** A group of skeletons. It adds no box of its own, so the parent lays out what is inside. */
export function SkeletonRegion({ label, children }: SkeletonRegionProps) {
  return (
    <div className={styles.region}>
      <span className={styles.label} role="status">
        {label}
      </span>
      <div className={styles.region} aria-hidden="true">
        {children}
      </div>
    </div>
  );
}

/** Makes the animation of row `index` start a little after the row above it. */
export function skeletonOrder(index: number): CSSProperties {
  const style: CSSProperties & Record<'--skeleton-order', number> = { '--skeleton-order': index };
  return style;
}

const LINE_WIDTHS = ['58%', '44%', '66%', '50%', '38%', '61%'];

/** A width for a line in row `index`, so the rows don't all look the same. */
export function skeletonLineWidth(index: number): string {
  return LINE_WIDTHS[index % LINE_WIDTHS.length];
}

/** Row numbers to map over. */
export function skeletonRows(count: number): number[] {
  return Array.from({ length: count }, (_, index) => index);
}

/** The class that fades content in where a skeleton was; nothing while still loading. */
export function revealClass(loading = false): string {
  return loading ? '' : styles.reveal;
}
