'use client';

import { autoUpdate, computePosition, flip, offset, shift, size } from '@floating-ui/dom';
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { findLanguage, searchLanguages, type CodeLanguage } from './languages';
import styles from './code.module.css';

const LIST_MAX_HEIGHT = 260;

/**
 * Picks the language of some code. Like SearchableSelect, but it also matches aliases ("py"),
 * ranks the matches, and draws its list above everything so the editor's scroll area can't cut
 * it off.
 */
export function LanguagePicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (language: string) => void;
}) {
  // Null while not typing, so the box shows the current language
  const [query, setQuery] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const id = useId();
  const current = findLanguage(value);
  const matches = open ? searchLanguages(query ?? '') : [];

  useEffect(() => {
    const input = inputRef.current;
    const list = listRef.current;
    if (!open || !input || !list) return;
    list.showPopover?.();
    // Starts at the current language
    list.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
    return autoUpdate(input, list, () => {
      void computePosition(input, list, {
        strategy: 'fixed',
        placement: 'bottom-end',
        middleware: [
          offset(4),
          flip(),
          shift({ padding: 8 }),
          size({
            padding: 8,
            apply: ({ availableHeight }) => {
              list.style.maxHeight = `${Math.min(LIST_MAX_HEIGHT, availableHeight)}px`;
            },
          }),
        ],
      }).then(({ x, y }) => {
        list.style.left = `${x}px`;
        list.style.top = `${y}px`;
      });
    });
  }, [open]);

  const show = () => {
    setActiveIndex(Math.max(0, searchLanguages('').findIndex((language) => language.id === current?.id)));
    setOpen(true);
  };

  const close = () => {
    setQuery(null);
    setOpen(false);
  };

  const pick = (language: CodeLanguage) => {
    if (language.id !== value) onChange(language.id);
    close();
  };

  const moveTo = (index: number) => {
    setActiveIndex(index);
    document.getElementById(`${id}-${index}`)?.scrollIntoView({ block: 'nearest' });
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (!open) show();
      else moveTo(Math.max(Math.min(activeIndex + 1, matches.length - 1), 0));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      moveTo(Math.max(activeIndex - 1, 0));
    } else if (event.key === 'Enter') {
      // Never submits the form around the editor
      event.preventDefault();
      if (open && matches[activeIndex]) pick(matches[activeIndex]);
    } else if (event.key === 'Escape' && open) {
      // In a dialog, only the list closes
      event.preventDefault();
      close();
    }
  };

  return (
    <div className={styles.picker}>
      {/* COPY-AUDIT: claude-opus */}
      <label htmlFor={`${id}-input`}>Language</label>
      <input
        ref={inputRef}
        id={`${id}-input`}
        type="text"
        role="combobox"
        aria-expanded={open}
        aria-controls={id}
        aria-autocomplete="list"
        aria-activedescendant={open && matches[activeIndex] ? `${id}-${activeIndex}` : undefined}
        autoComplete="off"
        spellCheck={false}
        value={query ?? current?.name ?? value}
        onFocus={(event) => event.currentTarget.select()}
        onClick={() => {
          if (!open) show();
        }}
        onBlur={close}
        onChange={(event) => {
          setQuery(event.target.value);
          setActiveIndex(0);
          setOpen(true);
        }}
        onKeyDown={handleKeyDown}
        className={styles.input}
      />
      {open && (
        <ul
          ref={listRef}
          id={id}
          popover="manual"
          role="listbox"
          // COPY-AUDIT: claude-opus
          aria-label="Languages"
          className={styles.languageList}
          // Keeps focus in the input, so a click on a language lands before the list closes
          onMouseDown={(event) => event.preventDefault()}
        >
          {/* COPY-AUDIT: claude-opus */}
          {matches.length === 0 && <li className={styles.noLanguage}>No matching languages</li>}
          {matches.map((language, index) => (
            <li
              key={language.id}
              id={`${id}-${index}`}
              role="option"
              aria-selected={language.id === current?.id}
              onMouseEnter={() => setActiveIndex(index)}
              onClick={() => pick(language)}
              className={`${styles.language} ${index === activeIndex ? styles.languageActive : ''}`}
            >
              {language.name}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
