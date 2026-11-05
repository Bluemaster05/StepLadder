import Link from "next/link";
import styles from "./header.module.css";

interface HeaderProps {
  variant?: "default" | "transparent" | "auth";
}

export default function Header({ variant = "default" }: HeaderProps) {
  const isTransparent = variant === "transparent" || variant === "auth";

  return (
    <header className={`${styles.header} ${isTransparent ? styles.transparent : ""}`}>
      <div className={styles.container}>
        <Link href="/" className={styles.logo}>
          StepLadder
        </Link>
        {variant !== "auth" && (
          <nav className={styles.nav}>
            <Link href="/register" className={styles.createAccountBtn}>
              Create account
            </Link>
            <Link href="/login" className={styles.loginLink}>
              Log In
            </Link>
          </nav>
        )}
      </div>
    </header>
  );
}
