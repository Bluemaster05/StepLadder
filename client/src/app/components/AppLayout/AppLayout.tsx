"use client";

import React, { useState } from "react";
import SideNav, { NavLinkItem } from "../SideNav/SideNav";
import styles from "./AppLayout.module.css";

export interface AppLayoutProps {
  children: React.ReactNode;
  brandTitle?: string;
  brandHref?: string;
  sectionTitle?: string;
  links: NavLinkItem[];
  footerLinks?: NavLinkItem[];
  showLogout?: boolean;
  onLogout?: () => void;
}

export default function AppLayout({
  children,
  brandTitle = "LabSite",
  brandHref = "/dashboard",
  sectionTitle,
  links,
  footerLinks,
  showLogout = true,
  onLogout,
}: AppLayoutProps) {
  const [isMobileOpen, setIsMobileOpen] = useState(false);

  return (
    <div className={styles.shell}>
      <SideNav
        brandTitle={brandTitle}
        brandHref={brandHref}
        sectionTitle={sectionTitle}
        links={links}
        footerLinks={footerLinks}
        showLogout={showLogout}
        onLogout={onLogout}
        isOpen={isMobileOpen}
        onClose={() => setIsMobileOpen(false)}
      />

      <div className={styles.mainWrapper}>
        <header className={styles.mobileHeader}>
          <div style={{ display: "flex", alignItems: "center" }}>
            <span className={styles.mobileBrand}>{brandTitle}</span>
            {sectionTitle && (
              <span className={styles.mobileSection}>/ {sectionTitle}</span>
            )}
          </div>
          <button
            type="button"
            className={styles.menuButton}
            onClick={() => setIsMobileOpen(true)}
            aria-label="Open navigation menu"
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="4" x2="20" y1="12" y2="12" />
              <line x1="4" x2="20" y1="6" y2="6" />
              <line x1="4" x2="20" y1="18" y2="18" />
            </svg>
          </button>
        </header>

        <main className={styles.content}>{children}</main>
      </div>
    </div>
  );
}

