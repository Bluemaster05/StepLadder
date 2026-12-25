import Link from "next/link";
import type { ReactNode } from "react";
import ThemeToggle from "../ThemeToggle";
import HeaderMenu from "./HeaderMenu";
import PrimaryArrowLink from "./PrimaryArrowLink";
import Wordmark from "./Wordmark";
import styles from "./header.module.css";

interface HeaderProps {
  variant?: "default" | "transparent" | "auth";
  /** Replaces the log in and sign up links for signed-in visitors. */
  signedInNav?: ReactNode;
  /** Plays a short load-in animation on the stepladder logo mark. */
  animateLogo?: boolean;
}

export default function Header({
  variant = "default",
  signedInNav,
  animateLogo = false,
}: HeaderProps) {
  const isAuth = variant === "auth";

  return (
    <header className={`${styles.header} ${isAuth ? styles.auth : ""}`}>
      <div className={styles.container}>
        <div className={styles.bar}>
          <Link href="/" className={styles.logo}>
            <Wordmark animate={animateLogo} />
          </Link>
          {isAuth ? (
            <nav className={styles.nav}>
              <ThemeToggle />
            </nav>
          ) : (
            <HeaderMenu>
              <ThemeToggle />
              {signedInNav ?? (
                <>
                  <Link href="/login" className={styles.navAction}>
                    Log in
                  </Link>
                  <PrimaryArrowLink href="/register">Get started</PrimaryArrowLink>
                </>
              )}
            </HeaderMenu>
          )}
        </div>
      </div>
    </header>
  );
}
