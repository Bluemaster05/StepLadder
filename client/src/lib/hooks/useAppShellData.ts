"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { getProfile, resendVerificationEmail } from "@/lib/api/auth.api";
import type { components } from "@/lib/api/client-settings/schema";
import { announceProfileUpdated, PROFILE_UPDATED_EVENT } from "@/lib/hooks/useGreetingName";
import { getArchivedCourseCount, getCourses, recordCourseVisit } from "@/lib/api/courses.api";
import { getAssignmentById } from "@/lib/api/assignments.api";
import { useLogout } from "@/lib/hooks/useLogout";
import { actionErrors } from "@/lib/notifications";
import { rolesForRoute } from "@/lib/routeAccess";
import { getUserFeedbackStatus } from "@/lib/api/user-feedback.api";
import {
  DEFAULT_SHELL_USER,
  getActiveAssignmentId,
  getActiveCourseId,
  moveCourseToFront,
  toShellCourse,
  toShellUser,
  type CurrentAssignmentInfo,
  type ShellCourse,
  type ShellUser,
} from "@/app/components/app-shell/types";
import type { VerifyEmailBannerState } from "@/app/components/app-shell/VerifyEmailBanner";

const actionError = actionErrors("verify-email");

/**
 * Data for the signed-in app shell: the user's profile, their courses (sidebar), whether to link
 * to feedback, the assignment in the current route (breadcrumb), and logout. Opening a course is
 * recorded, and moves it to the top of the sidebar's courses.
 */
export function useAppShellData(pathname: string) {
  const router = useRouter();
  const [userCourses, setUserCourses] = useState<ShellCourse[]>([]);
  // Until the first answer, whatever it is
  const [coursesLoading, setCoursesLoading] = useState(true);
  // A course list requested before this visit was saved can arrive after it, in the older order
  const lastVisitedCourseId = useRef<number | null>(null);
  // The sidebar links to Archived courses only when there is one
  const [hasArchivedCourses, setHasArchivedCourses] = useState(false);
  // Most servers don't collect feedback, so the links stay hidden until this one says it does
  const [feedbackEnabled, setFeedbackEnabled] = useState(false);
  const [currentAssignmentInfo, setCurrentAssignmentInfo] = useState<CurrentAssignmentInfo | null>(null);
  // The last assignment asked for that has answered, even if it couldn't be read
  const [answeredAssignmentId, setAnsweredAssignmentId] = useState<number | null>(null);
  const [user, setUser] = useState<ShellUser>(DEFAULT_SHELL_USER);
  // Null until the profile loads
  const [accountRoles, setAccountRoles] = useState<readonly string[] | null>(null);
  const [editingProfile, setEditingProfile] = useState(false);
  const [resending, setResending] = useState(false);
  const [resendMessage, setResendMessage] = useState<string | null>(null);

  useEffect(() => {
    async function loadUser() {
      try {
        const res = await getProfile();
        if (res.success && res.data) {
          setUser(toShellUser(res.data));
          setAccountRoles(res.data.roles);
        }
      } catch {
        // Fallback to initial display
      }
    }

    async function loadUserCourses() {
      try {
        const coursesRes = await getCourses();
        // After a failed reload the list from before is still right, or close to it
        if (!coursesRes.success) return;
        const loaded = coursesRes.data.map(toShellCourse);
        const visitedId = lastVisitedCourseId.current;
        setUserCourses(visitedId === null ? loaded : moveCourseToFront(loaded, visitedId));
      } catch {
        // Same as a failed reload
      } finally {
        setCoursesLoading(false);
      }
    }

    async function loadHasArchivedCourses() {
      try {
        const countRes = await getArchivedCourseCount();
        setHasArchivedCourses(countRes.success && countRes.data > 0);
      } catch {
        setHasArchivedCourses(false);
      }
    }

    async function loadFeedbackEnabled() {
      try {
        const res = await getUserFeedbackStatus();
        setFeedbackEnabled(Boolean(res.success && res.data?.enabled));
      } catch {
        setFeedbackEnabled(false);
      }
    }

    loadUser();
    loadUserCourses();
    loadHasArchivedCourses();
    loadFeedbackEnabled();

    const handleCoursesUpdated = () => {
      loadUserCourses();
      loadHasArchivedCourses();
    };

    // A name changed on the settings page
    const handleProfileUpdated = (e: Event) => {
      if (e instanceof CustomEvent && e.detail) setUser(toShellUser(e.detail));
    };

    window.addEventListener("courses-updated", handleCoursesUpdated);
    window.addEventListener(PROFILE_UPDATED_EVENT, handleProfileUpdated);
    return () => {
      window.removeEventListener("courses-updated", handleCoursesUpdated);
      window.removeEventListener(PROFILE_UPDATED_EVENT, handleProfileUpdated);
    };
  }, []);


  // With only a refresh token the proxy can't see the roles and lets the page through, so
  // apply the same rule here once they're known
  const allowedRoles = rolesForRoute(pathname);
  const isWrongSection =
    accountRoles !== null &&
    allowedRoles !== null &&
    !allowedRoles.some((role) => accountRoles.includes(role));
  useEffect(() => {
    if (isWrongSection) router.replace("/not-found");
  }, [isWrongSection, router]);

  const onLogout = useLogout();

  // Runs when the course changes, not on every page inside it
  const activeCourseId = getActiveCourseId(pathname);
  useEffect(() => {
    if (activeCourseId === null) return;
    const courseId = activeCourseId;
    async function recordVisit() {
      // Nothing on the page waits for this, so the page's own requests go first
      await getCourses().catch(() => undefined);
      try {
        const res = await recordCourseVisit(courseId);
        if (!res.success) return;
        lastVisitedCourseId.current = courseId;
        setUserCourses((courses) => moveCourseToFront(courses, courseId));
      } catch {
        // Only orders the course lists
      }
    }
    void recordVisit();
  }, [activeCourseId]);

  const activeAssignmentId = getActiveAssignmentId(pathname);

  useEffect(() => {
    if (!activeAssignmentId) {
      return;
    }
    let isCancelled = false;
    async function loadAssignment() {
      try {
        const res = await getAssignmentById(activeAssignmentId!);
        if (!isCancelled && res.success && res.data) {
          setCurrentAssignmentInfo({
            id: res.data.id,
            title: res.data.title,
            courseId: res.data.course?.id ?? 0,
            courseTitle: res.data.course?.title ?? "Course",
          });
        }
      } catch {
        // Fallback
      }
      if (!isCancelled) setAnsweredAssignmentId(activeAssignmentId);
    }
    loadAssignment();
    return () => {
      isCancelled = true;
    };
  }, [activeAssignmentId]);

  // Only once the profile has loaded, so the dialog starts from the real name
  const onEditProfile = useCallback(() => {
    if (user.email) setEditingProfile(true);
  }, [user.email]);
  const onCloseEditProfile = useCallback(() => setEditingProfile(false), []);
  const onProfileSaved = useCallback(
    (profile: components["schemas"]["UserResponseDto"]) => {
      setEditingProfile(false);
      setUser(toShellUser(profile));
      // The dashboard greeting reads its own copy of the profile
      announceProfileUpdated(profile);
    },
    []
  );

  const onResendVerification = useCallback(async () => {
    actionError.clear();
    setResending(true);
    const res = await resendVerificationEmail();
    setResending(false);
    if (res.success && res.data) setResendMessage(res.data.message);
    else actionError.show(res.error?.message ?? "Could not send a new link");
  }, []);

  // Only once the profile has loaded and says the email isn't verified
  const verifyEmailBanner: VerifyEmailBannerState | null =
    user.email && !user.emailVerified
      ? { email: user.email, sending: resending, message: resendMessage, onResend: onResendVerification }
      : null;

  return {
    user,
    isWrongSection,
    verifyEmailBanner,
    userCourses,
    coursesLoading,
    assignmentLoading: activeAssignmentId !== null && answeredAssignmentId !== activeAssignmentId,
    hasArchivedCourses,
    feedbackEnabled,
    currentAssignmentInfo,
    onLogout,
    editingProfile,
    onEditProfile,
    onCloseEditProfile,
    onProfileSaved,
  };
}
