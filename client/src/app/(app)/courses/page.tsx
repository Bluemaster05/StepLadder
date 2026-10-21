"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { getCourses } from "@/lib/api/courses.api";
import { getProfile } from "@/lib/api/auth.api";
import { isStaffAccount } from "@/lib/routeAccess";

export default function CoursesRedirectPage() {
  const router = useRouter();

  useEffect(() => {
    async function redirectFirstCourse() {
      let rolePrefix = "student";
      try {
        const profileRes = await getProfile();
        if (profileRes.success && profileRes.data && isStaffAccount(profileRes.data.roles)) {
          rolePrefix = "teacher";
        }
      } catch {}

      try {
        const res = await getCourses();
        if (res.success && res.data && res.data.length > 0) {
          const course = res.data[0];
          const courseRole = (course.role ?? "").toUpperCase();
          if (courseRole === "TEACHER") rolePrefix = "teacher";
          else if (courseRole === "TEACHING_ASSISTANT") rolePrefix = "ta";
          else if (courseRole === "STUDENT") rolePrefix = "student";

          router.replace(`/${rolePrefix}/courses/${course.id}`);
          return;
        }
      } catch {}

      router.replace(`/${rolePrefix}/courses/1`);
    }

    redirectFirstCourse();
  }, [router]);

  return null;
}
