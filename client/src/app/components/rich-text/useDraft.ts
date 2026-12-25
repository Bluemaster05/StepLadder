import { useState } from 'react';

/**
 * Text edited inside a node view. Node attributes come back a render after the keystroke that
 * changed them, and an input set to that late value jumps its caret to the end. Editing a local
 * copy keeps the caret in place. Changes made elsewhere, such as undo, still replace the copy.
 */
export function useDraft(
  value: string,
  onChange: (next: string) => void
): [string, (next: string) => void] {
  // `sent` holds edits the node hasn't shown yet
  const [state, setState] = useState<{ draft: string; seen: string; sent: string[] }>({
    draft: value,
    seen: value,
    sent: [],
  });

  if (value !== state.seen) {
    const echo = state.sent.indexOf(value);
    setState(
      echo === -1
        ? { draft: value, seen: value, sent: [] }
        : { ...state, seen: value, sent: state.sent.slice(echo + 1) }
    );
  }

  return [
    state.draft,
    (next) => {
      setState((current) => ({ ...current, draft: next, sent: [...current.sent, next] }));
      onChange(next);
    },
  ];
}
