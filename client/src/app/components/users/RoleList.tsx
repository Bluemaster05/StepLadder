import type { Role } from "./types";
import studentStyles from "@/app/(app)/teacher/courses/[courseId]/students/students.module.css";
import styles from "./users.module.css";

const ROLE_DOT: Record<Role, string> = {
  STUDENT: studentStyles.roleDotStudent,
  TEACHER: styles.roleDotTeacher,
  PLATFORM_ADMIN: styles.roleDotAdmin,
};

const ROLE_NAME: Record<Role, string> = {
  STUDENT: "student",
  TEACHER: "teacher",
  PLATFORM_ADMIN: "platform admin",
};

/** A user's roles as dot + [name] tags, like the course students list. */
export function RoleList({ roles }: { roles: Role[] }) {
  return (
    <span className={styles.roleList}>
      {roles.map((role) => (
        <span key={role} className={studentStyles.studentRoleRow}>
          <span className={`${studentStyles.roleDot} ${ROLE_DOT[role]}`} aria-hidden="true" />
          <span>[{ROLE_NAME[role]}]</span>
        </span>
      ))}
    </span>
  );
}
