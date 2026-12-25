'use client';

import { useEffect, useRef } from 'react';
import styles from './media.module.css';

interface ImageLightboxProps {
  src: string;
  alt: string;
  onClose: () => void;
}

/** An image over the whole window. Closes on Escape, the button, or a click outside the image. */
export function ImageLightbox({ src, alt, onClose }: ImageLightboxProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    dialogRef.current?.showModal();
  }, []);

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}
      // COPY-AUDIT: claude-opus
      aria-label={alt || 'Image'}
      className={styles.lightbox}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- data: URLs and any http(s) host */}
      <img src={src} alt={alt} className={styles.lightboxImage} />
      <div className={styles.lightboxBar}>
        {alt && <span>{alt}</span>}
        <button
          type="button"
          onClick={() => dialogRef.current?.close()}
          className={styles.lightboxClose}
        >
          {/* COPY-AUDIT: claude-opus */}
          Close
        </button>
      </div>
    </dialog>
  );
}
