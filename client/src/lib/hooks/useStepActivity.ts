'use client';

import { useEffect, useState } from 'react';
import { recordStepActivity } from '@/lib/api/analytics.api';

const TICK_MS = 5_000;
const SEND_EVERY_SECONDS = 60;
/** No mouse, keyboard or scrolling for this long means they are away, or reading very slowly. */
const IDLE_AFTER_MS = 3 * 60 * 1000;
/** Shorter than this isn't worth a request when the page closes. */
const MIN_FLUSH_SECONDS = 5;

const INPUT_EVENTS = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'scroll', 'touchstart'] as const;

/** The step a page element belongs to, from the card around it. */
function stepOf(target: EventTarget | null): number | null {
  const card = target instanceof Element ? target.closest<HTMLElement>('[data-step-id]') : null;
  return card ? Number(card.dataset.stepId) : null;
}

/**
 * Counts how long the student is active on the step they have open, for the teacher's
 * analytics. Only time with the page visible and some input counts. It sends a total once a
 * minute and never what they typed or clicked.
 *
 * With several steps open, time goes to the one they last clicked or typed in.
 */
export function useStepActivity(openStepIds: ReadonlySet<number>, enabled: boolean) {
  const [touchedId, setTouchedId] = useState<number | null>(null);
  const first = openStepIds.values().next();
  const stepId =
    touchedId !== null && openStepIds.has(touchedId) ? touchedId : first.done ? null : first.value;

  useEffect(() => {
    if (!enabled) return;
    const onTouch = (e: Event) => {
      const id = stepOf(e.target);
      if (id !== null) setTouchedId(id);
    };
    document.addEventListener('pointerdown', onTouch, true);
    document.addEventListener('focusin', onTouch, true);
    return () => {
      document.removeEventListener('pointerdown', onTouch, true);
      document.removeEventListener('focusin', onTouch, true);
    };
  }, [enabled]);

  useEffect(() => {
    if (!enabled || stepId === null) return;
    let pending = 0;
    let lastTick = Date.now();
    let lastInput = Date.now();

    const count = () => {
      const now = Date.now();
      const elapsed = now - lastTick;
      lastTick = now;
      const isActive = document.visibilityState === 'visible' && now - lastInput < IDLE_AFTER_MS;
      // A longer gap is the computer waking up, not time on the step
      if (isActive && elapsed < TICK_MS * 3) pending += elapsed / 1000;
    };
    const send = () => {
      const seconds = Math.round(pending);
      pending = 0;
      void recordStepActivity(stepId, seconds);
    };
    const onInput = () => {
      lastInput = Date.now();
    };
    const onHide = () => {
      if (document.visibilityState !== 'hidden') {
        lastTick = Date.now();
        lastInput = Date.now();
        return;
      }
      if (pending >= MIN_FLUSH_SECONDS) send();
    };

    // Says the step was opened
    send();
    const timer = setInterval(() => {
      count();
      if (pending >= SEND_EVERY_SECONDS) send();
    }, TICK_MS);
    for (const type of INPUT_EVENTS) {
      window.addEventListener(type, onInput, { passive: true, capture: true });
    }
    document.addEventListener('visibilitychange', onHide);
    return () => {
      clearInterval(timer);
      for (const type of INPUT_EVENTS) window.removeEventListener(type, onInput, { capture: true });
      document.removeEventListener('visibilitychange', onHide);
      count();
      if (pending >= MIN_FLUSH_SECONDS) send();
    };
  }, [enabled, stepId]);
}
