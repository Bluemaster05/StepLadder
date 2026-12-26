'use client';

import Link from 'next/link';
import { createContext, useContext, useEffect, useRef, useState, type ComponentProps } from 'react';

/** Long enough that moving the pointer across a link on the way to another doesn't count. */
const INTENT_DELAY_MS = 80;

/** What to do when the user is about to open a link. The app's layout loads that page's data. */
const LinkIntentContext = createContext<(href: string) => void>(() => undefined);
export const LinkIntentProvider = LinkIntentContext.Provider;

export type AppLinkProps = Omit<ComponentProps<typeof Link>, 'href'> & {
  href: string;
  /** One of many in a table: its page's code loads along with the data, not for every row on screen */
  isRow?: boolean;
};

/**
 * A link to another signed-in page. Next loads the page's code once the link is on screen, and
 * its data starts loading when the pointer or keyboard focus rests on it.
 *
 * Not for addresses that redirect depending on the user's data, like /courses: Next would keep
 * the answer. Those use a plain Link.
 */
export function AppLink({
  href,
  isRow = false,
  onPointerEnter,
  onPointerLeave,
  onPointerDown,
  onClick,
  onFocus,
  onBlur,
  ...props
}: AppLinkProps) {
  const onIntent = useContext(LinkIntentContext);
  const [isWanted, setIsWanted] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const start = () => {
    setIsWanted(true);
    onIntent(href);
  };
  const cancel = () => clearTimeout(timer.current);
  const startSoon = () => {
    cancel();
    timer.current = setTimeout(start, INTENT_DELAY_MS);
  };
  useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <Link
      // Without this, Next leaves out the pages with an id in their address until they're opened
      prefetch={!isRow || isWanted}
      {...props}
      href={href}
      onPointerEnter={(e) => {
        onPointerEnter?.(e);
        startSoon();
      }}
      onPointerLeave={(e) => {
        onPointerLeave?.(e);
        cancel();
      }}
      onPointerDown={(e) => {
        onPointerDown?.(e);
        // A finger going down may be the start of a scroll
        if (e.pointerType !== 'mouse' || e.button !== 0) return;
        cancel();
        start();
      }}
      onClick={(e) => {
        onClick?.(e);
        // Pressing the link focused it. Once the page opens, there's nothing left to fetch ahead
        cancel();
      }}
      onFocus={(e) => {
        onFocus?.(e);
        startSoon();
      }}
      onBlur={(e) => {
        onBlur?.(e);
        cancel();
      }}
    />
  );
}
