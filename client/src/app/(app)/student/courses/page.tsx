"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { getCourses } from "@/lib/api/courses.api";

export default function StudentCoursesRedirectPage() {
  const router = useRouter();

  useEffect(() => {
    async function redirectFirstStudentCourse() {
      try {
        const res = await getCourses();
        if (res.success && res.data && res.data.length > 0) {
          const studentCourse = res.data.find(
            (c) => (c.role ?? "STUDENT").toUpperCase() === "STUDENT"
          );
          if (studentCourse) {
            router.replace(`/student/courses/${studentCourse.id}`);
            return;
          }
          router.replace(`/student/courses/${res.data[0].id}`);
          return;
        }
      } catch {}
      router.replace("/student/dashboard");
    }

    redirectFirstStudentCourse();
  }, [router]);

  return null;
}
