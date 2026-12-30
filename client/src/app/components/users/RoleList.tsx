import type { Role } from "./types";
import styles from "./users.module.css";

const ROLE_DOT: Record<Role, string> = {
  STUDENT: styles.roleDotStudent,
  TEACHER: styles.roleDotTeacher,
  PLATFORM_VIEWER: styles.roleDotViewer,
  PLATFORM_ADMIN: styles.roleDotAdmin,
};

const ROLE_NAME: Record<Role, string> = {
  STUDENT: "Student",
  TEACHER: "Teacher",
  PLATFORM_VIEWER: "Platform viewer",
  PLATFORM_ADMIN: "Platform admin",
};

export function initialsFor(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");
}

/** A user's roles as small labeled pills. */
export function RoleList({ roles }: { roles: Role[] }) {
  return (
    <span className={styles.roleList}>
      {roles.map((role) => (
        <span key={role} className={styles.rolePill}>
          <span className={`${styles.roleDot} ${ROLE_DOT[role]}`} aria-hidden="true" />
          {ROLE_NAME[role]}
        </span>
      ))}
    </span>
  );
}
