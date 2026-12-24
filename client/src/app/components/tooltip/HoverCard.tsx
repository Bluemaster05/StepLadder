'use client';

import {
  useEffect,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';
import Popper, { type PopperProps } from '@mui/material/Popper';
import styles from './tooltip.module.css';

const OPEN_DELAY_MS = 250;
/** Time to move the mouse from the trigger to the card */
const CLOSE_DELAY_MS = 200;

const MODIFIERS: PopperProps['modifiers'] = [
  { name: 'offset', options: { offset: [0, 6] } },
  { name: 'preventOverflow', options: { padding: 12 } },
  { name: 'flip', options: { padding: 12 } },
];

export interface HoverCardProps {
  /** Names the card for screen readers */
  label: string;
  /** What the trigger button shows */
  trigger: ReactNode;
  /** Looks like a name in running text unless this is set */
  triggerClassName?: string;
  /** For when `trigger` alone doesn't say what the button is */
  triggerLabel?: string;
  /** Runs each time the card opens, e.g. to load what it shows */
  onOpen?: () => void;
  placement?: PopperProps['placement'];
  children: ReactNode;
}

/**
 * A small card with details and links. The mouse opens it by hovering; a click, tap or Enter
 * opens it until it is closed again. Its trigger is a button, so it can't go inside a link.
 */
export function HoverCard({
  label,
  trigger,
  triggerClassName = styles.textTrigger,
  triggerLabel,
  onOpen,
  placement = 'bottom',
  children,
}: HoverCardProps) {
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null);
  const [card, setCard] = useState<HTMLDivElement | null>(null);
  const [mode, setMode] = useState<'closed' | 'hover' | 'pinned'>('closed');
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const focusOnOpen = useRef(false);
  const isOpen = mode !== 'closed';

  useEffect(() => () => clearTimeout(timer.current), []);

  // Opened by keyboard: carry on inside the card, which sits at the end of the page
  useEffect(() => {
    if (!card || !focusOnOpen.current) return;
    focusOnOpen.current = false;
    card.focus({ preventScroll: true });
  }, [card]);

  useEffect(() => {
    if (!isOpen) return;
    const onPointerDown = (e: globalThis.PointerEvent) => {
      if (e.target instanceof Node && (card?.contains(e.target) || anchor?.contains(e.target))) return;
      setMode('closed');
    };
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      if (card?.contains(document.activeElement)) anchor?.focus();
      setMode('closed');
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [isOpen, card, anchor]);

  const open = (next: 'hover' | 'pinned') => {
    clearTimeout(timer.current);
    if (!isOpen) onOpen?.();
    setMode(next);
  };

  // Touch sends these too, but a tap is handled as a click
  const onPointerEnter = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') return;
    clearTimeout(timer.current);
    if (!isOpen) timer.current = setTimeout(() => open('hover'), OPEN_DELAY_MS);
  };
  const onPointerLeave = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') return;
    clearTimeout(timer.current);
    if (mode === 'hover') timer.current = setTimeout(() => setMode('closed'), CLOSE_DELAY_MS);
  };

  const onClick = (e: MouseEvent) => {
    if (mode === 'pinned') {
      setMode('closed');
      return;
    }
    // Enter and Space click with no press count
    if (e.detail === 0) {
      if (card) card.focus({ preventScroll: true });
      else focusOnOpen.current = true;
    }
    open('pinned');
  };

  // Tabbing past either end goes back to the trigger rather than the end of the page
  const onCardKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'Tab' || !card) return;
    const stops = [...card.querySelectorAll('a[href], button:not(:disabled)')];
    const active = document.activeElement;
    const isLeaving = e.shiftKey
      ? active === card || active === stops[0]
      : stops.length === 0 || active === stops[stops.length - 1];
    if (!isLeaving) return;
    e.preventDefault();
    anchor?.focus();
    setMode('closed');
  };

  const onCardBlur = (e: FocusEvent) => {
    const next = e.relatedTarget;
    if (next && !card?.contains(next) && !anchor?.contains(next)) setMode('closed');
  };

  return (
    <>
      <button
        ref={setAnchor}
        type="button"
        className={triggerClassName}
        aria-label={triggerLabel}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        onPointerEnter={onPointerEnter}
        onPointerLeave={onPointerLeave}
        onClick={onClick}
      >
        {trigger}
      </button>
      <Popper
        open={isOpen}
        anchorEl={anchor}
        placement={placement}
        modifiers={MODIFIERS}
        className={styles.cardLayer}
      >
        <div
          ref={setCard}
          role="dialog"
          aria-label={label}
          tabIndex={-1}
          className={styles.card}
          onPointerEnter={onPointerEnter}
          onPointerLeave={onPointerLeave}
          onKeyDown={onCardKeyDown}
          onBlur={onCardBlur}
        >
          {children}
        </div>
      </Popper>
    </>
  );
}
