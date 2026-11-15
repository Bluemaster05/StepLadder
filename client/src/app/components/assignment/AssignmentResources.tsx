'use client';

import { useRef, useState, type DragEvent } from 'react';
import AttachFileIcon from '@mui/icons-material/AttachFile';
import DeleteOutlinedIcon from '@mui/icons-material/DeleteOutlined';
import DescriptionOutlinedIcon from '@mui/icons-material/DescriptionOutlined';
import DownloadOutlinedIcon from '@mui/icons-material/DownloadOutlined';
import FolderZipOutlinedIcon from '@mui/icons-material/FolderZipOutlined';
import PictureAsPdfOutlinedIcon from '@mui/icons-material/PictureAsPdfOutlined';
import SlideshowOutlinedIcon from '@mui/icons-material/SlideshowOutlined';
import TableChartOutlinedIcon from '@mui/icons-material/TableChartOutlined';
import UploadFileOutlinedIcon from '@mui/icons-material/UploadFileOutlined';
import { formatFileSize, type AttachmentItem, type AttachmentsState } from './types';
import styles from './AssignmentPage.module.css';

export interface AttachmentManageProps {
  /** Value for the file picker's `accept`. */
  accept: string;
  onUpload: (files: File[]) => void;
  onRemove: (attachment: AttachmentItem) => void;
}

export interface AssignmentResourcesProps {
  attachments: AttachmentsState;
  /** Line under the heading. */
  subtitle: string;
  /** Upload and remove controls (teacher only). Without them the card only lists files. */
  manage?: AttachmentManageProps;
}

function FileTypeIcon({ attachment }: { attachment: AttachmentItem }) {
  const { mimeType, fileName } = attachment;
  const ext = fileName.toLowerCase().split('.').pop() ?? '';
  const sx = { fontSize: 22 };
  if (mimeType === 'application/pdf') return <PictureAsPdfOutlinedIcon sx={sx} />;
  if (mimeType === 'application/zip') return <FolderZipOutlinedIcon sx={sx} />;
  if (['xls', 'xlsx', 'ods', 'csv'].includes(ext)) return <TableChartOutlinedIcon sx={sx} />;
  if (['ppt', 'pptx', 'odp'].includes(ext)) return <SlideshowOutlinedIcon sx={sx} />;
  return <DescriptionOutlinedIcon sx={sx} />;
}

function AttachmentRow({
  attachment,
  isRemoving,
  onRemove,
}: {
  attachment: AttachmentItem;
  isRemoving: boolean;
  onRemove?: () => void;
}) {
  const isImage = attachment.mimeType.startsWith('image/');
  const openUrl = attachment.isInline ? attachment.viewUrl : attachment.downloadUrl;

  return (
    <li className={`${styles.resourceRow} ${isRemoving ? styles.resourceRowBusy : ''}`}>
      <a
        className={styles.resourceThumb}
        href={openUrl}
        target={attachment.isInline ? '_blank' : undefined}
        rel="noopener noreferrer"
        tabIndex={-1}
        aria-hidden="true"
      >
        {isImage ? (
          // A plain img: the file comes from the API with the user's cookies, not a static asset
          // eslint-disable-next-line @next/next/no-img-element
          <img src={attachment.viewUrl} alt="" loading="lazy" />
        ) : (
          <FileTypeIcon attachment={attachment} />
        )}
      </a>
      <div className={styles.resourceText}>
        <a
          className={styles.resourceName}
          href={openUrl}
          target={attachment.isInline ? '_blank' : undefined}
          rel="noopener noreferrer"
          title={attachment.isInline ? `Open ${attachment.fileName}` : `Download ${attachment.fileName}`}
        >
          {attachment.fileName}
        </a>
        <span className={styles.resourceMeta}>
          {(attachment.fileName.split('.').pop() ?? '').toUpperCase()} · {formatFileSize(attachment.sizeBytes)}
        </span>
      </div>
      <div className={styles.resourceActions}>
        <a
          className={styles.iconButton}
          href={attachment.downloadUrl}
          download
          aria-label={`Download ${attachment.fileName}`}
          title="Download"
        >
          <DownloadOutlinedIcon sx={{ fontSize: 18 }} />
        </a>
        {onRemove && (
          <button
            type="button"
            className={styles.iconButton}
            onClick={onRemove}
            disabled={isRemoving}
            aria-label={`Remove ${attachment.fileName}`}
            title="Remove"
          >
            <DeleteOutlinedIcon sx={{ fontSize: 18 }} />
          </button>
        )}
      </div>
    </li>
  );
}

/**
 * Files attached to the whole assignment (handouts, images, starter files). Everyone can
 * open and download them; with `manage`, teachers can add files (picker or drop) and remove them.
 */
export function AssignmentResources({ attachments, subtitle, manage }: AssignmentResourcesProps) {
  const { items, loading, error, uploadingNames, removingId } = attachments;
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const isUploading = uploadingNames.length > 0;

  const handleDrop = (e: DragEvent<HTMLElement>) => {
    if (!manage) return;
    e.preventDefault();
    setIsDragging(false);
    const files = Array.from(e.dataTransfer.files);
    if (files.length > 0) manage.onUpload(files);
  };

  const dropProps = manage
    ? {
        onDragOver: (e: DragEvent<HTMLElement>) => {
          e.preventDefault();
          setIsDragging(true);
        },
        onDragLeave: () => setIsDragging(false),
        onDrop: handleDrop,
      }
    : {};

  return (
    <section
      className={`${styles.resources} ${isDragging ? styles.resourcesDragging : ''}`}
      aria-labelledby="assignment-resources-title"
      {...dropProps}
    >
      <div className={styles.resourcesHead}>
        <div className={styles.resourcesHeading}>
          <AttachFileIcon sx={{ fontSize: 18 }} aria-hidden="true" />
          <h2 id="assignment-resources-title" className={styles.resourcesTitle}>
            Resources
          </h2>
          {items.length > 0 && <span className={styles.resourcesCount}>{items.length}</span>}
        </div>
        {manage && (
          <>
            <button
              type="button"
              className={styles.textButton}
              onClick={() => inputRef.current?.click()}
              disabled={isUploading}
            >
              <UploadFileOutlinedIcon sx={{ fontSize: 18 }} aria-hidden="true" />
              {isUploading ? 'Uploading…' : 'Add files'}
            </button>
            <input
              ref={inputRef}
              type="file"
              multiple
              accept={manage.accept}
              className={styles.visuallyHidden}
              aria-label="Choose files to attach"
              onChange={(e) => {
                const files = Array.from(e.target.files ?? []);
                e.target.value = '';
                manage.onUpload(files);
              }}
            />
          </>
        )}
      </div>
      <p className={styles.resourcesSub}>{subtitle}</p>

      {error && (
        <p className={styles.resourcesError} role="alert">
          {error}
        </p>
      )}

      {loading && items.length === 0 ? (
        <p className={styles.resourcesEmpty}>Loading files…</p>
      ) : items.length === 0 && !isUploading ? (
        manage ? (
          <button
            type="button"
            className={styles.resourcesDrop}
            onClick={() => inputRef.current?.click()}
          >
            <UploadFileOutlinedIcon sx={{ fontSize: 20 }} aria-hidden="true" />
            Drop files here or choose files to attach
            <span className={styles.resourcesDropHint}>
              Images, PDFs, Office documents, text and zip files
            </span>
          </button>
        ) : (
          <p className={styles.resourcesEmpty}>No files attached.</p>
        )
      ) : (
        <ul className={styles.resourceList}>
          {items.map((attachment) => (
            <AttachmentRow
              key={attachment.id}
              attachment={attachment}
              isRemoving={removingId === attachment.id}
              onRemove={manage ? () => manage.onRemove(attachment) : undefined}
            />
          ))}
          {uploadingNames.map((name) => (
            <li key={`uploading-${name}`} className={`${styles.resourceRow} ${styles.resourceRowBusy}`}>
              <span className={styles.resourceThumb} aria-hidden="true">
                <UploadFileOutlinedIcon sx={{ fontSize: 22 }} />
              </span>
              <div className={styles.resourceText}>
                <span className={styles.resourceName}>{name}</span>
                <span className={styles.resourceMeta}>Uploading…</span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
