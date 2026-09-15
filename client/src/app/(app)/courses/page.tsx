"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { getCourses } from "@/lib/api/courses.api";
import { getProfile } from "@/lib/api/auth.api";

export default function CoursesRedirectPage() {
  const router = useRouter();

  useEffect(() => {
    async function redirectFirstCourse() {
      let rolePrefix = "student";
      try {
        const profileRes = await getProfile();
        if (profileRes.success && profileRes.data) {
          const role = (profileRes.data.role || "").toUpperCase();
          if (role === "TEACHER" || role === "PLATFORM_ADMIN") {
            rolePrefix = "teacher";
          } else if (role === "TEACHING_ASSISTANT") {
            rolePrefix = "ta";
          }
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
