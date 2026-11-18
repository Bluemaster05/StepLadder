'use client';

import { useEffect, useRef } from 'react';
import '@xterm/xterm/css/xterm.css';
import type { ShellConnection } from './types';
import styles from './playground.module.css';

export interface ShellTerminalViewProps {
  connection: ShellConnection;
  /** Hidden terminals keep their output; they're refit when shown again. */
  visible: boolean;
  label: string;
}

/** Terminal colors from the app's theme tokens, so it follows light and dark mode. */
function terminalTheme() {
  const css = getComputedStyle(document.documentElement);
  const token = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
  const background = token('--bg', '#181D22');
  const primary = token('--primary', '#AB89F1');
  return {
    background,
    foreground: token('--text', '#FAF7F2'),
    cursor: primary,
    cursorAccent: background,
    selectionBackground: `${primary}55`,
  };
}

/**
 * One terminal, drawn with xterm.js (loaded on demand: it needs the browser). Keys go to the
 * connection and its output is written here; the connection belongs to the container hook.
 */
export function ShellTerminalView({ connection, visible, label }: ShellTerminalViewProps) {
  const host = useRef<HTMLDivElement>(null);
  const refit = useRef<(() => void) | null>(null);

  useEffect(() => {
    let disposed = false;
    let cleanup = () => {};
    void Promise.all([import('@xterm/xterm'), import('@xterm/addon-fit')]).then(([{ Terminal }, { FitAddon }]) => {
      const element = host.current;
      if (disposed || !element) return;
      const css = getComputedStyle(document.documentElement);
      const terminal = new Terminal({
        cursorBlink: true,
        fontFamily: css.getPropertyValue('--font-code').trim() || 'monospace',
        fontSize: 13,
        scrollback: 5000,
        theme: terminalTheme(),
      });
      const fit = new FitAddon();
      terminal.loadAddon(fit);
      terminal.open(element);
      // Fitting a hidden terminal measures nothing; wait until it's shown
      const fitIfShown = () => {
        if (element.offsetParent !== null) fit.fit();
      };
      fitIfShown();
      refit.current = fitIfShown;
      connection.resize(terminal.cols, terminal.rows);

      const stopListening = connection.listen((bytes) => terminal.write(bytes));
      const input = terminal.onData((data) => connection.send(data));
      const resized = terminal.onResize(({ cols, rows }) => connection.resize(cols, rows));
      const sizeObserver = new ResizeObserver(fitIfShown);
      sizeObserver.observe(element);
      const themeObserver = new MutationObserver(() => {
        terminal.options.theme = terminalTheme();
      });
      themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
      terminal.focus();

      cleanup = () => {
        refit.current = null;
        themeObserver.disconnect();
        sizeObserver.disconnect();
        resized.dispose();
        input.dispose();
        stopListening();
        terminal.dispose();
      };
    });
    return () => {
      disposed = true;
      cleanup();
    };
  }, [connection]);

  useEffect(() => {
    if (visible) refit.current?.();
  }, [visible]);

  return <div ref={host} className={styles.terminal} hidden={!visible} role="group" aria-label={label} />;
}
