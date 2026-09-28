"use client";

import { usePathname } from "next/navigation";
import { useAppShellData } from "@/lib/hooks/useAppShellData";
import { AppShell } from "@/app/components/app-shell";

export default function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const { user, userCourses, currentAssignmentInfo, onLogout } = useAppShellData(pathname);

  return (
    <AppShell
      pathname={pathname}
      user={user}
      userCourses={userCourses}
      currentAssignmentInfo={currentAssignmentInfo}
      onLogout={onLogout}
    >
      {children}
    </AppShell>
  );
}
