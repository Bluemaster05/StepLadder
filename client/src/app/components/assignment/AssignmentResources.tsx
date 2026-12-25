'use client';

import { Skeleton } from '@/app/components/skeleton';
import { ResourceSkeletons } from './AssignmentSkeletons';
import { useRef, useState, type DragEvent } from 'react';
import AddLinkIcon from '@mui/icons-material/AddLink';
import AttachFileIcon from '@mui/icons-material/AttachFile';
import DeleteOutlinedIcon from '@mui/icons-material/DeleteOutlined';
import DescriptionOutlinedIcon from '@mui/icons-material/DescriptionOutlined';
import DownloadOutlinedIcon from '@mui/icons-material/DownloadOutlined';
import FolderZipOutlinedIcon from '@mui/icons-material/FolderZipOutlined';
import LinkIcon from '@mui/icons-material/Link';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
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
  /** Adds a web link; resolves to whether it was added. */
  onAddLink: (link: { url: string; title?: string }) => Promise<boolean>;
  onRemove: (attachment: AttachmentItem) => void;
}

export interface AssignmentResourcesProps {
  attachments: AttachmentsState;
  /** Line under the heading. */
  subtitle?: string;
  title?: string;
  /** Unique id for the heading, when more than one list is on the page. */
  headingId?: string;
  /** A smaller list without its own card, for use inside a step or a form. */
  compact?: boolean;
  /** Upload, link and remove controls (teacher only). Without them the list only shows. */
  manage?: AttachmentManageProps;
}

function FileTypeIcon({ attachment }: { attachment: AttachmentItem }) {
  const { mimeType, fileName } = attachment;
  const ext = fileName.toLowerCase().split('.').pop() ?? '';
  const sx = { fontSize: 18 };
  if (attachment.kind === 'LINK') return <LinkIcon sx={sx} />;
  if (mimeType === 'application/pdf') return <PictureAsPdfOutlinedIcon sx={sx} />;
  if (mimeType === 'application/zip') return <FolderZipOutlinedIcon sx={sx} />;
  if (['xls', 'xlsx', 'ods', 'csv'].includes(ext)) return <TableChartOutlinedIcon sx={sx} />;
  if (['ppt', 'pptx', 'odp'].includes(ext)) return <SlideshowOutlinedIcon sx={sx} />;
  return <DescriptionOutlinedIcon sx={sx} />;
}

/** "example.com" for a link, "PDF · 120 KB" for a file. */
function attachmentMeta(attachment: AttachmentItem): string {
  if (attachment.kind === 'LINK') {
    try {
      return new URL(attachment.url ?? '').hostname;
    } catch {
      return 'Link';
    }
  }
  const ext = (attachment.fileName.split('.').pop() ?? '').toUpperCase();
  return attachment.sizeBytes == null ? ext : `${ext} · ${formatFileSize(attachment.sizeBytes)}`;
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
  const isLink = attachment.kind === 'LINK';
  const isImage = attachment.mimeType?.startsWith('image/') ?? false;
  const opensInTab = isLink || attachment.isInline;
  const openUrl = opensInTab || !attachment.downloadUrl ? attachment.viewUrl : attachment.downloadUrl;
  const verb = opensInTab ? 'Open' : 'Download';

  return (
    <li className={`${styles.resourceRow} ${isRemoving ? styles.resourceRowBusy : ''}`}>
      <a
        className={styles.resourceThumb}
        href={openUrl}
        target={opensInTab ? '_blank' : undefined}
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
          target={opensInTab ? '_blank' : undefined}
          rel="noopener noreferrer"
          title={`${verb} ${attachment.fileName}`}
        >
          {attachment.fileName}
        </a>
        <span className={styles.resourceMeta}>{attachmentMeta(attachment)}</span>
      </div>
      <div className={styles.resourceActions}>
        {isLink ? (
          <a
            className={styles.iconButton}
            href={attachment.viewUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Open ${attachment.fileName} in a new tab`}
            title="Open in a new tab"
          >
            <OpenInNewIcon sx={{ fontSize: 16 }} />
          </a>
        ) : (
          attachment.downloadUrl && (
            <a
              className={styles.iconButton}
              href={attachment.downloadUrl}
              download
              aria-label={`Download ${attachment.fileName}`}
              title="Download"
            >
              <DownloadOutlinedIcon sx={{ fontSize: 16 }} />
            </a>
          )
        )}
        {onRemove && (
          <button
            type="button"
            className={styles.iconButton}
            onClick={onRemove}
            disabled={isRemoving}
            aria-label={`Remove ${attachment.fileName}`}
            title="Remove"
          >
            <DeleteOutlinedIcon sx={{ fontSize: 16 }} />
          </button>
        )}
      </div>
    </li>
  );
}

/** Address and optional title for a new link. Not a <form>: it can sit inside the step editor's form. */
function AddLinkForm({
  idPrefix,
  isAdding,
  onAdd,
  onCancel,
}: {
  idPrefix: string;
  isAdding: boolean;
  onAdd: (link: { url: string; title?: string }) => Promise<boolean>;
  onCancel: () => void;
}) {
  const [url, setUrl] = useState('');
  const [title, setTitle] = useState('');

  const submit = async () => {
    const trimmedUrl = url.trim();
    if (!trimmedUrl || isAdding) return;
    // "example.com/page" means https; anything with a scheme goes to the server to check
    const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(trimmedUrl) ? trimmedUrl : `https://${trimmedUrl}`;
    const added = await onAdd({ url: withScheme, title: title.trim() || undefined });
    if (added) onCancel();
  };

  return (
    <div
      className={styles.linkForm}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          void submit();
        } else if (e.key === 'Escape') {
          // Closes this form, not the dialog around it
          e.stopPropagation();
          onCancel();
        }
      }}
    >
      <div className={styles.linkFormFields}>
        <label className={styles.linkFormField} htmlFor={`${idPrefix}-link-url`}>
          <span>Web address</span>
          <input
            id={`${idPrefix}-link-url`}
            className={styles.linkInput}
            type="url"
            inputMode="url"
            placeholder="https://..."
            maxLength={2000}
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            autoFocus
          />
        </label>
        <label className={styles.linkFormField} htmlFor={`${idPrefix}-link-title`}>
          <span>Title (optional)</span>
          <input
            id={`${idPrefix}-link-title`}
            className={styles.linkInput}
            type="text"
            placeholder="Shown instead of the address"
            maxLength={255}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>
      </div>
      <div className={styles.linkFormButtons}>
        <button type="button" className={styles.smallButton} onClick={onCancel} disabled={isAdding}>
          Cancel
        </button>
        <button
          type="button"
          className={`${styles.smallButton} ${styles.smallButtonPrimary}`}
          onClick={() => void submit()}
          disabled={isAdding || !url.trim()}
        >
          {isAdding ? 'Adding…' : 'Add link'}
        </button>
      </div>
    </div>
  );
}

/**
 * Files and links attached to an assignment or a step (handouts, images, starter files,
 * reference pages). Everyone can open them; with `manage`, teachers can add files (picker or
 * drop) and links, and remove them.
 */
export function AssignmentResources({
  attachments,
  subtitle,
  title = 'Resources',
  headingId = 'assignment-resources-title',
  compact = false,
  manage,
}: AssignmentResourcesProps) {
  const { items, loading, error, uploadingNames, removingId, isAddingLink } = attachments;
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [showLinkForm, setShowLinkForm] = useState(false);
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

  const HeadingTag = compact ? 'h3' : 'h2';

  return (
    <section
      className={`${compact ? styles.resourcesCompact : styles.resources} ${isDragging ? styles.resourcesDragging : ''}`}
      aria-labelledby={headingId}
      {...dropProps}
    >
      <div className={styles.resourcesHead}>
        <div className={styles.resourcesHeading}>
          <AttachFileIcon sx={{ fontSize: 16 }} aria-hidden="true" />
          <HeadingTag
            id={headingId}
            className={compact ? styles.resourcesTitleCompact : styles.resourcesTitle}
          >
            {title}
          </HeadingTag>
          {items.length > 0 && <span className={styles.resourcesCount}>{items.length}</span>}
        </div>
        {manage && (
          <div className={styles.resourcesButtons}>
            <button
              type="button"
              className={styles.textButton}
              onClick={() => setShowLinkForm(true)}
              disabled={showLinkForm}
            >
              <AddLinkIcon sx={{ fontSize: 16 }} aria-hidden="true" />
              Add link
            </button>
            <button
              type="button"
              className={styles.textButton}
              onClick={() => inputRef.current?.click()}
              disabled={isUploading}
            >
              <UploadFileOutlinedIcon sx={{ fontSize: 16 }} aria-hidden="true" />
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
          </div>
        )}
      </div>
      {subtitle && <p className={styles.resourcesSub}>{subtitle}</p>}

      {error && (
        <p className={styles.resourcesError} role="alert">
          {error}
        </p>
      )}

      {manage && showLinkForm && (
        <AddLinkForm
          idPrefix={headingId}
          isAdding={isAddingLink}
          onAdd={manage.onAddLink}
          onCancel={() => setShowLinkForm(false)}
        />
      )}

      {loading && items.length === 0 ? (
        // As tall as the box for dropping files, which is there until some are attached
        manage ? <Skeleton variant="block" width="100%" height="100px" /> : <ResourceSkeletons />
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
          <p className={styles.resourcesEmpty}>No files or links attached</p>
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
                <UploadFileOutlinedIcon sx={{ fontSize: 18 }} />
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
