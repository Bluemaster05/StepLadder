'use client';

import { useId, useState, type KeyboardEvent } from 'react';
import styles from './SearchableSelect.module.css';

export interface SearchableSelectOption {
  value: string;
  label: string;
}

/** Rows drawn at once; a longer list is narrowed by typing */
const MAX_SHOWN = 50;

export interface SearchableSelectProps {
  id?: string;
  value: string;
  options: SearchableSelectOption[];
  onChange: (value: string) => void;
  /** The "show everything" or default choice; listed first, until something is typed */
  allOption?: SearchableSelectOption;
  ariaLabel?: string;
  placeholder?: string;
  disabled?: boolean;
  /** Lets each page keep its own control styling */
  inputClassName?: string;
  emptyText?: string;
}

/**
 * A dropdown you can type into: the list narrows to options whose label contains the text.
 * Arrow keys move through the matches, Enter picks one, Escape closes without changing anything.
 */
export function SearchableSelect({
  id,
  value,
  options,
  onChange,
  allOption,
  ariaLabel,
  placeholder = 'Type to search',
  disabled = false,
  inputClassName = '',
  emptyText = 'No matches',
}: SearchableSelectProps) {
  const listId = useId();
  // Null while not typing, so the input shows the current choice
  const [query, setQuery] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  const allChoices = allOption ? [allOption, ...options] : options;
  const selected = allChoices.find((option) => option.value === value) ?? allOption;
  const search = (query ?? '').trim().toLowerCase();
  const allMatches = search
    ? options.filter((option) => option.label.toLowerCase().includes(search))
    : allChoices;
  const matches = allMatches.slice(0, MAX_SHOWN);
  const hiddenCount = allMatches.length - matches.length;
  const active = Math.min(activeIndex, Math.max(matches.length - 1, 0));

  const close = () => {
    setQuery(null);
    setOpen(false);
  };

  const choose = (option: SearchableSelectOption) => {
    onChange(option.value);
    close();
  };

  const moveTo = (index: number) => {
    setActiveIndex(index);
    document.getElementById(`${listId}-${index}`)?.scrollIntoView({ block: 'nearest' });
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!open) setOpen(true);
      else moveTo(Math.min(active + 1, matches.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      moveTo(Math.max(active - 1, 0));
    } else if (e.key === 'Enter') {
      if (open && matches[active]) {
        e.preventDefault();
        choose(matches[active]);
      }
    } else if (e.key === 'Escape' && open) {
      e.preventDefault();
      // In a dialog, only the list closes
      e.stopPropagation();
      close();
    }
  };

  return (
    <div className={styles.wrapper}>
      <input
        id={id}
        type="text"
        role="combobox"
        className={`${styles.input} ${inputClassName}`}
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && matches[active] ? `${listId}-${active}` : undefined}
        placeholder={placeholder}
        disabled={disabled}
        autoComplete="off"
        value={query ?? selected?.label ?? ''}
        onFocus={(e) => {
          e.target.select();
          setActiveIndex(0);
          setOpen(true);
        }}
        // After a choice the input keeps focus, so opening the list again selects the text too
        onClick={(e) => {
          if (open) return;
          e.currentTarget.select();
          setActiveIndex(0);
          setOpen(true);
        }}
        onBlur={close}
        onChange={(e) => {
          setQuery(e.target.value);
          setActiveIndex(0);
          setOpen(true);
        }}
        onKeyDown={handleKeyDown}
      />
      {open && (
        <ul id={listId} role="listbox" className={styles.list} aria-label={ariaLabel}>
          {matches.length === 0 ? (
            <li className={styles.empty}>{emptyText}</li>
          ) : (
            matches.map((option, index) => (
              <li
                key={option.value}
                id={`${listId}-${index}`}
                role="option"
                aria-selected={option.value === value}
                className={`${styles.option} ${index === active ? styles.optionActive : ''} ${
                  option.value === value ? styles.optionSelected : ''
                }`}
                // Keeps focus in the input so the click below still lands
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setActiveIndex(index)}
                onClick={() => choose(option)}
              >
                {option.label}
              </li>
            ))
          )}
          {hiddenCount > 0 && (
            <li className={styles.empty} role="presentation">
              {hiddenCount} more. Keep typing to narrow the list.
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
