'use client';

import { useRef, useState, type ChangeEvent } from 'react';
import { isImageSrc, type CarouselImage } from '../nodeAttrs';
import { useDraft } from '../useDraft';
import { readImageFile } from './readImageFile';
import styles from './media.module.css';

interface ImageCarouselEditorProps {
  images: CarouselImage[];
  showCaptions: boolean;
  onImagesChange: (images: CarouselImage[]) => void;
  onShowCaptionsChange: (showCaptions: boolean) => void;
  /** Removes the whole block */
  onRemove: () => void;
}

/** Adds, describes, reorders and removes the images of a carousel. */
export function ImageCarouselEditor({
  images,
  showCaptions,
  onImagesChange,
  onShowCaptionsChange,
  onRemove,
}: ImageCarouselEditorProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [url, setUrl] = useState('');
  const trimmedUrl = url.trim();

  const handleFiles = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    const added = await Promise.all(
      files.map(async (file) => ({ src: await readImageFile(file), alt: '' }))
    );
    onImagesChange([...images, ...added.filter((image) => isImageSrc(image.src))]);
  };

  const addUrl = () => {
    if (!isImageSrc(trimmedUrl)) return;
    onImagesChange([...images, { src: trimmedUrl, alt: '' }]);
    setUrl('');
  };

  const move = (index: number, step: number) => {
    const next = [...images];
    [next[index], next[index + step]] = [next[index + step], next[index]];
    onImagesChange(next);
  };

  return (
    <>
      <div className={styles.panelHeader}>
        {/* COPY-AUDIT: claude-opus */}
        <span className={styles.panelTitle}>Image carousel</span>
        <label className={styles.check}>
          <input
            type="checkbox"
            checked={showCaptions}
            onChange={(event) => onShowCaptionsChange(event.target.checked)}
          />
          {/* COPY-AUDIT: claude-opus */}
          Show captions
        </label>
        <button type="button" onClick={onRemove} className={styles.textBtn}>
          {/* COPY-AUDIT: claude-opus */}
          Remove carousel
        </button>
      </div>

      {images.map((image, index) => (
        <div key={`${index}/${image.src.length}/${image.src.slice(-40)}`} className={styles.row}>
          {/* eslint-disable-next-line @next/next/no-img-element -- data: URLs and any host */}
          <img src={image.src} alt="" className={styles.thumbnail} />
          <DescriptionInput
            value={image.alt}
            position={index + 1}
            onChange={(alt) =>
              onImagesChange(images.map((other, i) => (i === index ? { ...other, alt } : other)))
            }
          />
          <div className={styles.rowActions}>
            {/* COPY-AUDIT: claude-opus */}
            <button
              type="button"
              aria-label={`Move image ${index + 1} up`}
              disabled={index === 0}
              onClick={() => move(index, -1)}
              className={styles.iconBtn}
            >
              ↑
            </button>
            {/* COPY-AUDIT: claude-opus */}
            <button
              type="button"
              aria-label={`Move image ${index + 1} down`}
              disabled={index === images.length - 1}
              onClick={() => move(index, 1)}
              className={styles.iconBtn}
            >
              ↓
            </button>
            {/* COPY-AUDIT: claude-opus */}
            <button
              type="button"
              aria-label={`Remove image ${index + 1}`}
              onClick={() => onImagesChange(images.filter((_, i) => i !== index))}
              className={styles.iconBtn}
            >
              ✕
            </button>
          </div>
        </div>
      ))}

      <div className={styles.addRow}>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(event) => void handleFiles(event)}
        />
        <button type="button" onClick={() => fileInputRef.current?.click()} className={styles.btn}>
          {/* COPY-AUDIT: claude-opus */}
          Upload images
        </button>
        {/* COPY-AUDIT: claude-opus */}
        <input
          type="url"
          aria-label="Image URL"
          placeholder="or paste an image URL"
          value={url}
          onChange={(event) => setUrl(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter') return;
            // Enter would submit the form around the editor
            event.preventDefault();
            addUrl();
          }}
          className={styles.input}
        />
        <button
          type="button"
          onClick={addUrl}
          disabled={!isImageSrc(trimmedUrl)}
          className={styles.btn}
        >
          {/* COPY-AUDIT: claude-opus */}
          Add
        </button>
      </div>
    </>
  );
}

function DescriptionInput({
  value,
  position,
  onChange,
}: {
  value: string;
  position: number;
  onChange: (alt: string) => void;
}) {
  const [draft, setDraft] = useDraft(value, onChange);
  return (
    // COPY-AUDIT: claude-opus
    <input
      type="text"
      aria-label={`Description of image ${position}`}
      placeholder="Description"
      value={draft}
      onChange={(event) => setDraft(event.target.value)}
      onKeyDown={(event) => {
        if (event.key === 'Enter') event.preventDefault();
      }}
      className={styles.input}
    />
  );
}
