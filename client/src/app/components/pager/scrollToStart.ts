/** The sticky page header, plus a little room */
const HEADER_PX = 72;

/** What scrolls the element: a scrolling box around it, or else the page. */
function scrollerOf(element: HTMLElement): Element | null {
  for (let box = element.parentElement; box && box !== document.body; box = box.parentElement) {
    const { overflowY } = getComputedStyle(box);
    if ((overflowY === 'auto' || overflowY === 'scroll') && box.scrollHeight > box.clientHeight) return box;
  }
  return document.scrollingElement;
}

/** After changing page from the bottom of a list, starts the reader at its top. */
export function scrollToStart(list: HTMLElement | null): void {
  if (!list) return;
  const scroller = scrollerOf(list);
  if (!scroller) return;
  const viewTop = scroller === document.scrollingElement ? 0 : scroller.getBoundingClientRect().top;
  const offset = list.getBoundingClientRect().top - viewTop - HEADER_PX;
  if (offset < 0) scroller.scrollBy({ top: offset });
}
