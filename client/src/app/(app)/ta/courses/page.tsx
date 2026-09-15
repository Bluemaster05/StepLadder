"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { getCourses } from "@/lib/api/courses.api";

export default function TaCoursesRedirectPage() {
  const router = useRouter();

  useEffect(() => {
    async function redirectFirstTaCourse() {
      try {
        const res = await getCourses();
        if (res.success && res.data && res.data.length > 0) {
          const taCourse = res.data.find(
            (c) => (c.role ?? "").toUpperCase() === "TEACHING_ASSISTANT"
          );
          if (taCourse) {
            router.replace(`/ta/courses/${taCourse.id}`);
            return;
          }
          router.replace(`/ta/courses/${res.data[0].id}`);
          return;
        }
      } catch {}
      router.replace("/student/dashboard");
    }

    redirectFirstTaCourse();
  }, [router]);

  return null;
}
