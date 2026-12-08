"use client";

import { usePathname } from "next/navigation";
import { useAppShellData } from "@/lib/hooks/useAppShellData";
import { AppShell } from "@/app/components/app-shell";
import { EditProfileModalContainer } from "./EditProfileModalContainer";

export default function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const {
    user,
    userCourses,
    hasArchivedCourses,
    currentAssignmentInfo,
    onLogout,
    editingProfile,
    onEditProfile,
    onCloseEditProfile,
    onProfileSaved,
  } = useAppShellData(pathname);

  return (
    <AppShell
      pathname={pathname}
      user={user}
      userCourses={userCourses}
      hasArchivedCourses={hasArchivedCourses}
      currentAssignmentInfo={currentAssignmentInfo}
      onLogout={onLogout}
      onEditProfile={onEditProfile}
      appVersion={process.env.NEXT_PUBLIC_APP_VERSION ?? "dev"}
    >
      {children}
      {editingProfile && (
        <EditProfileModalContainer
          user={user}
          onClose={onCloseEditProfile}
          onSaved={onProfileSaved}
        />
      )}
    </AppShell>
  );
}
