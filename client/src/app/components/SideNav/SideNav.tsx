"use client";

import React, { useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { logout } from "@/lib/api/auth.api";
import styles from "./SideNav.module.css";

export type IconType =
  | "dashboard"
  | "courses"
  | "assignments"
  | "submissions"
  | "users"
  | "settings"
  | "logout";

export interface NavLinkItem {
  label: string;
  href: string;
  icon?: React.ReactNode | IconType;
  badge?: string | number;
  exact?: boolean;
}

export interface SideNavProps {
  brandTitle?: string;
  brandHref?: string;
  sectionTitle?: string;
  links: NavLinkItem[];
  footerLinks?: NavLinkItem[];
  showLogout?: boolean;
  onLogout?: () => void;
  isOpen?: boolean;
  onClose?: () => void;
}

function renderIcon(icon?: React.ReactNode | IconType) {
  if (!icon) return null;
  if (React.isValidElement(icon)) {
    return icon;
  }

  switch (icon) {
    case "dashboard":
      return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect width="7" height="9" x="3" y="3" rx="1" />
          <rect width="7" height="5" x="14" y="3" rx="1" />
          <rect width="7" height="9" x="14" y="12" rx="1" />
          <rect width="7" height="5" x="3" y="16" rx="1" />
        </svg>
      );
    case "courses":
      return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1-2.5-2.5Z" />
          <path d="M6 6h10" />
          <path d="M6 10h10" />
        </svg>
      );
    case "assignments":
      return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
          <rect width="8" height="4" x="8" y="2" rx="1" ry="1" />
          <path d="M9 12h6" />
          <path d="M9 16h6" />
        </svg>
      );
    case "submissions":
      return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <polyline points="20 6 9 17 4 12" />
        </svg>
      );
    case "users":
      return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
          <path d="M16 3.13a4 4 0 0 1 0 7.75" />
        </svg>
      );
    case "settings":
      return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
        </svg>
      );
    case "logout":
      return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
          <polyline points="16 17 21 12 16 7" />
          <line x1="21" y1="12" x2="9" y2="12" />
        </svg>
      );
    default:
      return null;
  }
}

export default function SideNav({
  brandTitle = "LabSite",
  brandHref = "/dashboard",
  sectionTitle,
  links = [],
  footerLinks = [],
  showLogout = true,
  onLogout,
  isOpen = false,
  onClose,
}: SideNavProps) {
  const pathname = usePathname();

  // Close drawer on path navigation
  useEffect(() => {
    if (isOpen && onClose) {
      onClose();
    }
  }, [pathname]);

  function isLinkActive(link: NavLinkItem): boolean {
    if (link.exact || link.href === "/dashboard" || link.href === "/") {
      return pathname === link.href;
    }
    return pathname === link.href || pathname.startsWith(link.href + "/");
  }

  async function handleLogout() {
    if (onLogout) {
      onLogout();
      return;
    }
    await logout();
    window.location.href = "/";
  }

  return (
    <>
      {isOpen && <div className={styles.backdrop} onClick={onClose} aria-hidden="true" />}
      <aside className={`${styles.sidebar} ${isOpen ? styles.sidebarOpen : ""}`}>
        <div className={styles.header}>
          <div className={styles.brandRow}>
            <Link href={brandHref} className={styles.brand} onClick={onClose}>
              {brandTitle}
            </Link>
            {onClose && (
              <button
                type="button"
                className={styles.closeButton}
                onClick={onClose}
                aria-label="Close navigation"
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            )}
          </div>
          {sectionTitle && <span className={styles.sectionBadge}>{sectionTitle}</span>}
        </div>

        <nav className={styles.navContainer} aria-label="Main Navigation">
          {links.map((link) => {
            const active = isLinkActive(link);
            return (
              <Link
                key={link.href}
                href={link.href}
                className={`${styles.navLink} ${active ? styles.active : ""}`}
                onClick={onClose}
              >
                {link.icon && (
                  <span className={styles.iconWrapper}>
                    {renderIcon(link.icon)}
                  </span>
                )}
                <span className={styles.label}>{link.label}</span>
                {link.badge !== undefined && (
                  <span className={styles.badge}>{link.badge}</span>
                )}
              </Link>
            );
          })}
        </nav>

        {(footerLinks.length > 0 || showLogout) && (
          <div className={styles.footer}>
            {footerLinks.map((link) => {
              const active = isLinkActive(link);
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  className={`${styles.navLink} ${active ? styles.active : ""}`}
                  onClick={onClose}
                >
                  {link.icon && (
                    <span className={styles.iconWrapper}>
                      {renderIcon(link.icon)}
                    </span>
                  )}
                  <span className={styles.label}>{link.label}</span>
                  {link.badge !== undefined && (
                    <span className={styles.badge}>{link.badge}</span>
                  )}
                </Link>
              );
            })}

            {showLogout && (
              <button
                type="button"
                className={styles.logoutButton}
                onClick={handleLogout}
              >
                <span className={styles.iconWrapper}>
                  {renderIcon("logout")}
                </span>
                <span className={styles.label}>Log out</span>
              </button>
            )}
          </div>
        )}
      </aside>
    </>
  );
}

