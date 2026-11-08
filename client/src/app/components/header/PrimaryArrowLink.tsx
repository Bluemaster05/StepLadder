import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowUpRightIcon } from "./icons";
import styles from "./header.module.css";

interface PrimaryArrowLinkProps {
  href: string;
  children: ReactNode;
}

export default function PrimaryArrowLink({ href, children }: PrimaryArrowLinkProps) {
  return (
    <Link href={href} className={styles.primaryLink}>
      {children}
      <span className={styles.primaryLinkArrow}>
        <ArrowUpRightIcon />
      </span>
    </Link>
  );
}
