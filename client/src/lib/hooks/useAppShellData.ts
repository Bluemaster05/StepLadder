"use client";

import { useCallback, useEffect, useState } from "react";
import { getProfile, logout } from "@/lib/api/auth.api";
import type { components } from "@/lib/api/client-settings/schema";
import { announceProfileUpdated } from "@/lib/hooks/useGreetingName";
import { getCourses } from "@/lib/api/courses.api";
import { getAssignmentById } from "@/lib/api/assignments.api";
import {
  DEFAULT_SHELL_USER,
  getActiveAssignmentId,
  toShellCourse,
  toShellUser,
  type CurrentAssignmentInfo,
  type ShellCourse,
  type ShellUser,
} from "@/app/components/app-shell/types";

/**
 * Data for the signed-in app shell: the user's profile, their courses (sidebar), the assignment
 * in the current route (breadcrumb), and logout.
 */
export function useAppShellData(pathname: string) {
  const [userCourses, setUserCourses] = useState<ShellCourse[]>([]);
  // The sidebar links to Archived courses only when there is one
  const [hasArchivedCourses, setHasArchivedCourses] = useState(false);
  const [currentAssignmentInfo, setCurrentAssignmentInfo] = useState<CurrentAssignmentInfo | null>(null);
  const [user, setUser] = useState<ShellUser>(DEFAULT_SHELL_USER);
  const [editingProfile, setEditingProfile] = useState(false);

  useEffect(() => {
    async function loadUser() {
      try {
        const res = await getProfile();
        if (res.success && res.data) {
          setUser(toShellUser(res.data));
        }
      } catch {
        // Fallback to initial display
      }
    }

    async function loadUserCourses() {
      try {
        const coursesRes = await getCourses();
        if (coursesRes.success && coursesRes.data && coursesRes.data.length > 0) {
          setUserCourses(coursesRes.data.map(toShellCourse));
        } else {
          setUserCourses([]);
        }
      } catch {
        setUserCourses([]);
      }
    }

    async function loadHasArchivedCourses() {
      try {
        const archivedRes = await getCourses({ archived: true });
        setHasArchivedCourses(Boolean(archivedRes.success && archivedRes.data && archivedRes.data.length > 0));
      } catch {
        setHasArchivedCourses(false);
      }
    }

    loadUser();
    loadUserCourses();
    loadHasArchivedCourses();

    const handleCoursesUpdated = () => {
      loadUserCourses();
      loadHasArchivedCourses();
    };

    window.addEventListener("courses-updated", handleCoursesUpdated);
    return () => {
      window.removeEventListener("courses-updated", handleCoursesUpdated);
    };
  }, []);


  async function handleLogout() {
    try {
      await logout();
    } catch { }
    window.location.href = "/";
  }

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

  return {
    user,
    userCourses,
    hasArchivedCourses,
    currentAssignmentInfo,
    onLogout: handleLogout,
    editingProfile,
    onEditProfile,
    onCloseEditProfile,
    onProfileSaved,
  };
}
