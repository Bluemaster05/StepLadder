'use client';

import { memo, useEffect, useMemo, useState } from 'react';
import { codeColors } from './codeColors';
import { recolor } from './recolor';
import { MAX_COLORED_LENGTH, type CodeLine } from './types';
import styles from './code.module.css';

/** The code's lines, colored as soon as the colors are known. Null while it is shown plain. */
function useColoredLines(code: string, path: string): CodeLine[] | null {
  const [colored, setColored] = useState<{ path: string; lines: CodeLine[] } | null>(null);

  useEffect(() => {
    let cancelled = false;
    void codeColors(code, path).then((lines) => {
      if (!cancelled) setColored(lines && { path, lines });
    });
    return () => {
      cancelled = true;
    };
  }, [code, path]);

  return useMemo(
    () => (colored?.path === path ? recolor(code, colored.lines) : null),
    [code, path, colored]
  );
}

function sameLine(a: { line: CodeLine }, b: { line: CodeLine }): boolean {
  return (
    a.line === b.line ||
    (a.line.length === b.line.length &&
      a.line.every((token, i) => token.content === b.line[i].content && token.color === b.line[i].color))
  );
}

/** Text in spans, never markup: the code is a student's. */
const Line = memo(function Line({ line }: { line: CodeLine }) {
  return (
    <>
      {line.map((token, i) => (
        <span key={i} style={{ color: token.color }}>
          {token.content}
        </span>
      ))}
      {'\n'}
    </>
  );
}, sameLine);

function ColoredCode({ code, path }: { code: string; path: string }) {
  const lines = useColoredLines(code, path);
  // The extra line break gives an empty last line its height
  if (!lines) return `${code}\n`;
  return lines.map((line, i) => <Line key={i} line={line} />);
}

export interface CodeViewProps {
  code: string;
  /** The file's name decides its language. */
  path: string;
}

/** A file's text with syntax colors. Fills its flex column and scrolls. */
export function CodeView({ code, path }: CodeViewProps) {
  // Carriage returns would make every line differ from its colored version
  const text = useMemo(() => code.replace(/\r\n/g, '\n').replace(/\n$/, ''), [code]);
  return (
    <div className={styles.box} tabIndex={0} role="region" aria-label={path}>
      <pre className={styles.code}>
        <ColoredCode code={text} path={path} />
      </pre>
    </div>
  );
}

export interface CodeEditorProps extends CodeViewProps {
  onChange: (code: string) => void;
  readOnly?: boolean;
}

/**
 * A text box with syntax colors: the real text box is see-through and lies exactly over the
 * colored code. Both wrap the same way, so they need the same font, padding and width.
 */
export function CodeEditor({ code, path, onChange, readOnly = false }: CodeEditorProps) {
  // Decided once, as switching would replace the text box while it's being typed in
  const [isColored] = useState(code.length <= MAX_COLORED_LENGTH);
  const input = (
    <textarea
      className={`${styles.code} ${isColored ? styles.overlay : styles.plain}`}
      value={code}
      onChange={(e) => onChange(e.target.value)}
      aria-label={path}
      spellCheck={false}
      autoCapitalize="off"
      autoCorrect="off"
      readOnly={readOnly}
      autoFocus
    />
  );
  if (!isColored) return input;
  return (
    <div className={`${styles.box} ${styles.editing}`}>
      <div className={styles.stack}>
        <pre className={styles.code} aria-hidden="true">
          <ColoredCode code={code} path={path} />
        </pre>
        {input}
      </div>
    </div>
  );
}
