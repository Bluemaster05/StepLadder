import { useRef, useState } from 'react';
import { scrollToStart } from './scrollToStart';

export interface PagedListOptions {
  pageSize: number;
  /** Going back to page 1 whenever this changes, e.g. the search and filters joined together */
  resetKey?: string;
}

/**
 * Pages through a list that is already loaded. Show `pageItems`, put `listRef` on the element
 * around them, and spread `pager` into a Pager.
 */
export function usePagedList<T, E extends HTMLElement = HTMLDivElement>(
  items: T[],
  { pageSize, resetKey = '' }: PagedListOptions
) {
  const listRef = useRef<E>(null);
  const [position, setPosition] = useState({ resetKey, page: 1 });

  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
  // The last page can disappear, e.g. when its only row is deleted
  const page = position.resetKey === resetKey ? Math.min(position.page, totalPages) : 1;

  return {
    listRef,
    pageItems: items.slice((page - 1) * pageSize, page * pageSize),
    pager: {
      page,
      totalPages,
      pageSize,
      total: items.length,
      onPageChange: (next: number) => {
        setPosition({ resetKey, page: next });
        scrollToStart(listRef.current);
      },
    },
  };
}
