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
          router.replace(`/courses/${res.data[0].id}`);
          return;
        }
      } catch {}
      router.replace("/courses/1");
    }

    redirectFirstCourse();
  }, [router]);

  return null;
}
