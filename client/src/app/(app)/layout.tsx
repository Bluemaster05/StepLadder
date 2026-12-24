"use client";

import { usePathname } from "next/navigation";
import { useAppShellData } from "@/lib/hooks/useAppShellData";
import { AppShell, VerifyEmailBanner } from "@/app/components/app-shell";
import { EditProfileModalContainer } from "./EditProfileModalContainer";
import { useApiFileLinks } from "@/lib/hooks/useApiFileLinks";

export default function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  useApiFileLinks();
  const {
    user,
    isWrongSection,
    verifyEmailBanner,
    userCourses,
    hasArchivedCourses,
    feedbackEnabled,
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
      feedbackEnabled={feedbackEnabled}
      currentAssignmentInfo={currentAssignmentInfo}
      onLogout={onLogout}
      onEditProfile={onEditProfile}
      banner={verifyEmailBanner && <VerifyEmailBanner {...verifyEmailBanner} />}
      appVersion={process.env.NEXT_PUBLIC_APP_VERSION ?? "dev"}
    >
      {isWrongSection ? null : children}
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
