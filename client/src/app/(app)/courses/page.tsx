"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { getCourses } from "@/lib/api/courses.api";

export default function CoursesRedirectPage() {
  const router = useRouter();

  useEffect(() => {
    async function redirectFirstCourse() {
      try {
        const res = await getCourses();
        if (res.success && res.data && res.data.length > 0) {
          const course = res.data[0];
          const courseRole = (course.role ?? "").toUpperCase();
          let rolePrefix = "student";
          if (courseRole === "TEACHER") rolePrefix = "teacher";
          else if (courseRole === "TEACHING_ASSISTANT") rolePrefix = "ta";

          router.replace(`/${rolePrefix}/courses/${course.id}`);
          return;
        }
      } catch {}

      // No course to open; /dashboard picks the account's own one
      router.replace("/dashboard");
    }

    redirectFirstCourse();
  }, [router]);

  return null;
}
