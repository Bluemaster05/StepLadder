import Header from "./components/header/header";
import styles from "./landing/landing.module.css";
import Link from "next/link";

import { Google_Sans_Flex } from "next/font/google";

const googleSans = Google_Sans_Flex({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-google-sans",
});

export default function Home() {
  return (
    <>
      <Header />
      <main className={googleSans.className}>
        <section className={styles.hero}>
          <h1>Run and grade code assignments with confidence</h1>
          <p>
            LabSite lets teachers create labs and assignments, students submit
            code, and everything runs securely in isolated containers.
          </p>
          <div className={styles.actions}>
            <Link href="/login" className={styles.primary}>
              Create an account
            </Link>
            <Link href="/login" className={styles.feature}>
              Other Option
            </Link>
          </div>
        </section>
        <section className={styles.features}>
          <div className={styles.feature}>
            <h3>For Teachers</h3>
            <p>
              Create assignments with custom steps, upload grading code, and
              auto-grade submissions in isolated Docker containers.
            </p>
          </div>
          <div className={styles.feature}>
            <h3>For Students</h3>
            <p>
              Log into your classes, view assignments, write code in the
              browser, and submit your work with a single click.
            </p>
          </div>
          <div className={styles.feature}>
            <h3>Secure & Isolated</h3>
            <p>
              Every submission runs in its own container with network access
              disabled, memory limits, and a strict timeout.
            </p>
          </div>
        </section>
      </main>
    </>
  );
}