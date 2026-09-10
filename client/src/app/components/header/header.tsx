import Link from "next/link";
import styles from "./header.module.css";
import { Momo_Signature } from "next/font/google";
import { Google_Sans_Flex } from "next/font/google";

const momoSignature = Momo_Signature({
  subsets: ["latin"],
  weight: ["400"],
  variable: "--font-momo-signature",
});

const googleSans = Google_Sans_Flex({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-google-sans",
});


export default function Header() {
  return (
    <header className={styles.header}>
      <div className={styles.container}>
        <Link href="/" className={styles.logo + " " + momoSignature.className}>
          LabSite
        </Link>
        <nav className={styles.nav}>
          <Link href="/" className={ styles.accent + " " + googleSans.className}>
            Sign Up
          </Link>
          <Link href="/login" className={googleSans.className}>
            Log in
          </Link>
        </nav>
      </div>
    </header>
  );
}
