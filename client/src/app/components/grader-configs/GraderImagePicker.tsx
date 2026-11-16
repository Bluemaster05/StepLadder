'use client';

import { useState } from 'react';
import type { GraderImageDto } from './types';
import styles from './grader-configs.module.css';

export interface GraderImagePickerProps {
  /** The approved images, in display order; null while they load. */
  images: GraderImageDto[] | null;
  value: string;
  onChange: (image: string) => void;
  disabled: boolean;
}

function containsAll(fields: string[], words: string[]): boolean {
  const text = fields.join(' ').toLowerCase();
  return words.every((word) => text.includes(word));
}

/**
 * Images matching the search by name, environment or tag. Only when none do, also search
 * what's included and the description: most images include Python (grading needs it), so
 * "python" should find the Python image, not all of them.
 */
function search(images: GraderImageDto[], query: string): GraderImageDto[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return images;
  const main = images.filter((image) => containsAll([image.name, image.environment, image.image], words));
  if (main.length > 0) return main;
  return images.filter((image) =>
    containsAll([image.name, image.environment, image.image, image.description, ...image.included], words),
  );
}

/** Choose a grader image from a searchable list that shows what each one runs and includes. */
export function GraderImagePicker({ images, value, onChange, disabled }: GraderImagePickerProps) {
  const [query, setQuery] = useState('');

  // Until the list loads (or if the saved image is no longer approved), still show the current one
  const known = images ?? [];
  const options: GraderImageDto[] = known.some((image) => image.image === value)
    ? known
    : [{ image: value, name: value, environment: '', description: '', included: [] }, ...known];
  const selected = options.find((image) => image.image === value);
  const shown = search(options, query);

  return (
    <fieldset className={`${styles.field} ${styles.fieldWide} ${styles.fieldset}`}>
      <legend className={styles.label}>Image</legend>
      <input
        type="search"
        className={`${styles.input} ${styles.imageSearch}`}
        placeholder="Search images, e.g. python, java, ubuntu, gcc"
        aria-label="Search grader images"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        disabled={disabled}
      />
      <div className={styles.imageList} role="radiogroup" aria-label="Grader image">
        {shown.map((image) => {
          const checked = image.image === value;
          return (
            <label
              key={image.image}
              className={`${styles.imageRow} ${checked ? styles.imageRowSelected : ''} ${
                disabled ? styles.imageRowDisabled : ''
              }`}
            >
              <input
                type="radio"
                name="graderImage"
                className={styles.imageRadio}
                value={image.image}
                checked={checked}
                onChange={() => onChange(image.image)}
                disabled={disabled}
              />
              <span className={styles.imageHeading}>
                <span className={styles.imageName}>{image.name}</span>
                {image.environment && <span className={styles.imageEnvironment}>{image.environment}</span>}
                <span className={`${styles.imageTag} ${styles.mono}`}>{image.image}</span>
              </span>
              {image.included.length > 0 && (
                <span className={styles.imageIncluded}>
                  <span className={styles.visuallyHidden}>Includes: </span>
                  {image.included.map((tool) => (
                    <span key={tool} className={styles.imageTool}>
                      {tool}
                    </span>
                  ))}
                </span>
              )}
            </label>
          );
        })}
        {shown.length === 0 && <p className={styles.imageEmpty}>No images match &ldquo;{query}&rdquo;.</p>}
      </div>
      <span className={styles.hint}>
        {selected && (
          <>
            <strong>{selected.name}</strong>
            {selected.description ? `: ${selected.description} ` : '. '}
          </>
        )}
        Anything else can be installed with a setup command.
      </span>
    </fieldset>
  );
}
