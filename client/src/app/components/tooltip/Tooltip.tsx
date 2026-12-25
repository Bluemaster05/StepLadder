'use client';

import type { ReactElement, ReactNode } from 'react';
import Fade from '@mui/material/Fade';
import MuiTooltip, { type TooltipProps as MuiTooltipProps } from '@mui/material/Tooltip';
import styles from './tooltip.module.css';

/** Space kept between a tooltip and the edge of the screen */
const SCREEN_GAP = 12;

/** Long enough to read a sentence or two after lifting a finger */
const TOUCH_READING_MS = 6000;

export interface TooltipProps {
  /** What to say. Nothing shows when this is empty. */
  content: ReactNode;
  /** One element that takes a ref. A disabled control needs `DisabledReason` instead. */
  children: ReactElement;
  placement?: MuiTooltipProps['placement'];
  /** Shows on a tap. Leave off where a tap already does something, such as on a link. */
  openOnTap?: boolean;
  /** For tooltips that also open some other way, such as on a click */
  open?: boolean;
  onOpen?: () => void;
  onClose?: () => void;
}

/** A short explanation on hover, keyboard focus or touch. For anything with links, use `HoverCard`. */
export function Tooltip({
  content,
  children,
  placement = 'top',
  openOnTap = false,
  open,
  onOpen,
  onClose,
}: TooltipProps) {
  return (
    <MuiTooltip
      // Not a bare string, or MUI also sets the browser's own `title` tooltip
      title={content ? <>{content}</> : ''}
      describeChild
      placement={placement}
      enterDelay={200}
      enterNextDelay={100}
      enterTouchDelay={openOnTap ? 0 : undefined}
      leaveTouchDelay={TOUCH_READING_MS}
      open={open}
      onOpen={onOpen}
      onClose={onClose}
      slots={{ transition: Fade }}
      slotProps={{
        tooltip: { className: styles.tooltip },
        transition: { timeout: 120 },
        popper: {
          modifiers: [
            { name: 'preventOverflow', options: { padding: SCREEN_GAP } },
            { name: 'flip', options: { padding: SCREEN_GAP } },
          ],
        },
      }}
    >
      {children}
    </MuiTooltip>
  );
}
