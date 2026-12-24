import { useState } from 'react';

/** Course cards on a dashboard before "Show all" */
const CARDS_SHOWN = 8;

/** The first course cards, and the rest once asked for. */
export function useShownCourses<T>(courses: T[]) {
  const [showAll, setShowAll] = useState(false);
  // A single hidden course takes the same room as the button that would show it
  const isLong = courses.length > CARDS_SHOWN + 1;
  return {
    shownCourses: isLong && !showAll ? courses.slice(0, CARDS_SHOWN) : courses,
    toggle: isLong
      ? {
          label: showAll ? 'Show fewer courses' : `Show all ${courses.length} courses`,
          onClick: () => setShowAll((shown) => !shown),
        }
      : null,
  };
}
