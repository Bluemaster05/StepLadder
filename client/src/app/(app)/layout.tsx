"use client";

import { useCallback } from "react";
import { usePathname } from "next/navigation";
import { useAppShellData } from "@/lib/hooks/useAppShellData";
import { AppShell, VerifyEmailBanner } from "@/app/components/app-shell";
import { LinkIntentProvider } from "@/app/components/app-link";
import { EditProfileModalContainer } from "./EditProfileModalContainer";
import { NotificationBellContainer } from "./NotificationBellContainer";
import { SettleBeforePaint } from "./SettleBeforePaint";
import { useApiFileLinks } from "@/lib/hooks/useApiFileLinks";
import { prefetchPageData } from "@/lib/prefetchPageData";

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
    coursesLoading,
    assignmentLoading,
    hasArchivedCourses,
    feedbackEnabled,
    currentAssignmentInfo,
    onLogout,
    editingProfile,
    onEditProfile,
    onCloseEditProfile,
    onProfileSaved,
  } = useAppShellData(pathname);

  // Links to the page that's already open have nothing to load
  const onLinkIntent = useCallback(
    (href: string) => {
      if (href !== pathname) prefetchPageData(href);
    },
    [pathname]
  );

  return (
    <LinkIntentProvider value={onLinkIntent}>
      <SettleBeforePaint pathname={pathname} />
      <AppShell
        pathname={pathname}
        user={user}
        userCourses={userCourses}
        coursesLoading={coursesLoading}
        assignmentLoading={assignmentLoading}
        hasArchivedCourses={hasArchivedCourses}
        feedbackEnabled={feedbackEnabled}
        currentAssignmentInfo={currentAssignmentInfo}
        onLogout={onLogout}
        onEditProfile={onEditProfile}
        notificationBell={<NotificationBellContainer />}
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
    </LinkIntentProvider>
  );
}
