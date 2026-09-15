"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { getCourses } from "@/lib/api/courses.api";

export default function TeacherCoursesRedirectPage() {
  const router = useRouter();

  useEffect(() => {
    async function redirectFirstTeacherCourse() {
      try {
        const res = await getCourses();
        if (res.success && res.data && res.data.length > 0) {
          const teacherCourse = res.data.find(
            (c) => (c.role ?? "TEACHER").toUpperCase() === "TEACHER"
          );
          if (teacherCourse) {
            router.replace(`/teacher/courses/${teacherCourse.id}`);
            return;
          }
          router.replace(`/teacher/courses/${res.data[0].id}`);
          return;
        }
      } catch {}
      router.replace("/teacher/dashboard");
    }

    redirectFirstTeacherCourse();
  }, [router]);

  return null;
}
