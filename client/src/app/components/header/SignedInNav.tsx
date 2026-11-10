import Link from "next/link";
import { LogOutIcon, ProfileIcon } from "./icons";
import styles from "./header.module.css";

interface SignedInNavProps {
  onLogout: () => void;
}

export function SignedInNav({ onLogout }: SignedInNavProps) {
  return (
    <>
      <Link href="/dashboard" className={styles.navAction}>
        <ProfileIcon />
        My Account
      </Link>
      <button type="button" className={styles.navAction} onClick={onLogout}>
        <LogOutIcon />
        Log out
      </button>
    </>
  );
}
