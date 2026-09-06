import styles from "./RoleBadge.module.css";

interface RoleBadgeProps {
  role?: "STUDENT" | "TEACHING_ASSISTANT" | "TEACHER" | string;
  className?: string;
}

export default function RoleBadge({ role, className }: RoleBadgeProps) {
  if (!role) return null;

  let label = role;
  let variantClass = "";

  if (role === "TEACHING_ASSISTANT") {
    label = "TA";
    variantClass = styles.ta;
  } else if (role === "STUDENT") {
    label = "Student";
    variantClass = styles.student;
  } else if (role === "TEACHER") {
    label = "Teacher";
    variantClass = styles.teacher;
  }

  return (
    <span
      className={`${styles.badge} ${variantClass} ${className ?? ""}`.trim()}
      title={`Your role: ${label}`}
    >
      {label}
    </span>
  );
}
