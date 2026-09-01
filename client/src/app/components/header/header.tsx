import Link from "next/link";
import styles from "./header.module.css";

export default function Header() {
  return (
    <header className={styles.header}>
      <div className={styles.container}>
        <Link href="/" className={styles.logo}>
          LabSite
        </Link>
        <nav className={styles.nav}>
          <Link href="/login">Log in</Link>
        </nav>
      </div>
    </header>
  );
}
