"use client";

import { useState } from "react";
import { RichTextViewer, type JSONContent } from "@/app/components/rich-text";
import styles from "./StepGradingView.module.css";
import { submissionFileUrl, submittedFileName } from "@/lib/submissionFiles";
import { isZipName, type BrowseSubmissionFiles } from "@/app/components/zip-browser";

export function SubmissionContentDisplay({
  content,
  submissionId,
  onBrowseFiles,
}: {
  content?: string | null;
  submissionId: number;
  /** Opens the files inside a submitted zip. */
  onBrowseFiles?: BrowseSubmissionFiles;
}) {
  const [viewRaw, setViewRaw] = useState(false);

  if (!content) {
    return <div className={styles.contentBox}>Empty submission</div>;
  }

  const fileName = submittedFileName(content);
  if (fileName) {
    return (
      <div className={styles.fileRow}>
        <a
          href={submissionFileUrl(submissionId)}
          target="_blank"
          rel="noopener noreferrer"
          className={styles.fileDownloadBox}
          title="Open or download the submitted file"
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            <polyline points="7 10 12 15 17 10" />
            <line x1="12" y1="15" x2="12" y2="3" />
          </svg>
          <span>{fileName}</span>
        </a>
        {onBrowseFiles && isZipName(fileName) && (
          <button
            type="button"
            className={styles.fileDownloadBox}
            onClick={() => onBrowseFiles(submissionId, fileName)}
          >
            Browse files
          </button>
        )}
      </div>
    );
  }

  // Check if content is TipTap JSON doc
  let parsedJsonDoc: JSONContent | null = null;
  const trimmed = content.trim();

  if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
    try {
      const obj = JSON.parse(trimmed);
      if (obj && typeof obj === "object" && obj.type === "doc") {
        parsedJsonDoc = obj as JSONContent;
      }
    } catch {
      // Not JSON
    }
  }

  const isHtml = !parsedJsonDoc && trimmed.startsWith("<") && trimmed.endsWith(">");

  if (parsedJsonDoc || isHtml) {
    return (
      <div className={styles.richTextWrapper}>
        <div className={styles.contentHeaderRow}>
          <button
            type="button"
            className={styles.toggleRawBtn}
            onClick={() => setViewRaw(!viewRaw)}
          >
            {viewRaw ? "View Formatted Text" : "View Raw"}
          </button>
        </div>

        {viewRaw ? (
          <div className={styles.contentBox}>{content}</div>
        ) : (
          <div className={styles.richTextContentBox}>
            {/* The text, not the parsed doc: a new object would reload the viewer on every render */}
            <RichTextViewer content={trimmed} />
          </div>
        )}
      </div>
    );
  }

  return <div className={styles.contentBox}>{content}</div>;
}
