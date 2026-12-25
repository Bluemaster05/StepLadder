"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { MenuIcon } from "./icons";
import styles from "./header.module.css";

/** The header's nav items: a row on wide screens, a menu behind a hamburger button on phones. */
export default function HeaderMenu({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const navId = useId();
  const wrapperRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    // Covers both a tap outside and tabbing out of the menu
    const onLeave = (e: Event) => {
      if (e.target instanceof Node && !wrapperRef.current?.contains(e.target)) setOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onLeave);
    document.addEventListener("focusin", onLeave);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onLeave);
      document.removeEventListener("focusin", onLeave);
    };
  }, [open]);

  return (
    <div ref={wrapperRef}>
      <button
        ref={buttonRef}
        type="button"
        className={styles.menuButton}
        onClick={() => setOpen(!open)}
        aria-label="Toggle navigation menu"
        aria-expanded={open}
        aria-controls={navId}
      >
        <MenuIcon />
      </button>
      <nav id={navId} className={`${styles.nav} ${styles.menu} ${open ? styles.menuOpen : ""}`}>
        {children}
      </nav>
    </div>
  );
}
