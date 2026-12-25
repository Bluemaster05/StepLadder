'use client';

import { useState, type KeyboardEvent } from 'react';
import type { CarouselImage } from '../nodeAttrs';
import { ImageLightbox } from './ImageLightbox';
import styles from './media.module.css';

/** Where an image sits relative to the shown one: 0 centered, 1 and -1 beside it, else hidden. */
function offsetOf(index: number, active: number, count: number): number {
  const offset = index - active;
  // Wraps around, so the last image sits left of the first
  if (offset > count / 2) return offset - count;
  if (offset < -count / 2) return offset + count;
  return offset;
}

function slideClass(offset: number): string {
  if (offset === 0) return styles.slideActive;
  if (offset === -1) return styles.slideBefore;
  if (offset === 1) return styles.slideAfter;
  return offset < 0 ? styles.slideHiddenBefore : styles.slideHiddenAfter;
}

/**
 * Images one at a time, with faded neighbors to each side. Arrow keys, the arrow buttons and
 * clicking a neighbor move between them; clicking the shown image opens it full size.
 */
export function ImageCarouselView({
  images,
  showCaptions,
}: {
  images: CarouselImage[];
  showCaptions: boolean;
}) {
  const [selected, setSelected] = useState(0);
  const [isZoomed, setIsZoomed] = useState(false);
  const count = images.length;
  const active = Math.min(selected, count - 1);
  const current = images[active];
  if (!current) return null;

  const go = (step: number) => setSelected((active + step + count) % count);

  const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    go(event.key === 'ArrowLeft' ? -1 : 1);
  };

  return (
    // COPY-AUDIT: claude-opus
    <section
      aria-roledescription="carousel"
      aria-label="Images"
      onKeyDown={handleKeyDown}
      className={styles.carousel}
    >
      <div className={styles.stage}>
        {images.map((image, index) => {
          const offset = offsetOf(index, active, count);
          const isActive = offset === 0;
          return (
            <button
              key={index}
              type="button"
              aria-hidden={!isActive}
              // COPY-AUDIT: claude-opus
              aria-label={`View full size${image.alt ? `: ${image.alt}` : ''}`}
              tabIndex={isActive ? 0 : -1}
              disabled={Math.abs(offset) > 1}
              onClick={() => (isActive ? setIsZoomed(true) : setSelected(index))}
              className={`${styles.slide} ${slideClass(offset)}`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- data: URLs and any host */}
              <img src={image.src} alt={image.alt} loading="lazy" className={styles.slideImage} />
            </button>
          );
        })}
      </div>

      {count > 1 && (
        <div className={styles.controls}>
          {/* COPY-AUDIT: claude-opus */}
          <button
            type="button"
            aria-label="Previous image"
            onClick={() => go(-1)}
            className={styles.arrow}
          >
            ←
          </button>
          <span aria-live="polite" className={styles.counter}>
            {active + 1} / {count}
            <span className={styles.srOnly}>{current.alt && `: ${current.alt}`}</span>
          </span>
          {/* COPY-AUDIT: claude-opus */}
          <button
            type="button"
            aria-label="Next image"
            onClick={() => go(1)}
            className={styles.arrow}
          >
            →
          </button>
        </div>
      )}
      {/* Below the arrows, so they stay put as captions change length */}
      {showCaptions && images.some((image) => image.alt) && (
        <p className={`${styles.caption} ${styles.carouselCaption}`}>{current.alt}</p>
      )}
      {isZoomed && (
        <ImageLightbox src={current.src} alt={current.alt} onClose={() => setIsZoomed(false)} />
      )}
    </section>
  );
}
