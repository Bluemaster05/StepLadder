'use client';

import { useEffect, useRef, useState } from 'react';
import { Tooltip } from './Tooltip';

export interface TruncatedTextProps {
  /** The full text, on one line that ends in an ellipsis when it doesn't fit */
  children: string;
  /** Sets the ellipsis (overflow, text-overflow and white-space) */
  className: string;
  /** Off inside a link, button or label, which can't hold another tab stop */
  focusable?: boolean;
}

/** Text that may be cut off. The tooltip has all of it, and only shows when some is hidden. */
export function TruncatedText({ children, className, focusable = true }: TruncatedTextProps) {
  const ref = useRef<HTMLSpanElement>(null);
  const [isCut, setIsCut] = useState(false);
  const canFocus = focusable && isCut;

  useEffect(() => {
    const element = ref.current;
    if (!element || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => setIsCut(element.scrollWidth > element.clientWidth));
    observer.observe(element);
    return () => observer.disconnect();
  }, [children]);

  return (
    <Tooltip content={isCut ? children : null} openOnTap={canFocus}>
      <span ref={ref} className={className} tabIndex={canFocus ? 0 : undefined}>
        {children}
      </span>
    </Tooltip>
  );
}
