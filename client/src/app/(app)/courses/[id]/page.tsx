"use client";

import { useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import { getCourseById } from "@/lib/api/courses.api";
import { getProfile } from "@/lib/api/auth.api";

export default function CourseIdRedirectPage() {
  const params = useParams();
  const router = useRouter();
  const courseId = params?.id ? Number(params.id) : 1;

  useEffect(() => {
    async function determineRoleAndRedirect() {
      let rolePrefix = "student";

      try {
        const [profileRes, courseRes] = await Promise.all([
          getProfile().catch(() => ({ success: false, data: null })),
          getCourseById(courseId).catch(() => ({ success: false, data: null })),
        ]);

        if (courseRes.success && courseRes.data?.role) {
          const courseRole = courseRes.data.role.toUpperCase();
          if (courseRole === "TEACHER") rolePrefix = "teacher";
          else if (courseRole === "TEACHING_ASSISTANT") rolePrefix = "ta";
          else if (courseRole === "STUDENT") rolePrefix = "student";
        } else if (profileRes.success && profileRes.data?.role) {
          const userRole = profileRes.data.role.toUpperCase();
          if (userRole === "TEACHER" || userRole === "PLATFORM_ADMIN") {
            rolePrefix = "teacher";
          } else if (userRole === "TEACHING_ASSISTANT") {
            rolePrefix = "ta";
          }
        }
      } catch {}

      router.replace(`/${rolePrefix}/courses/${courseId}`);
    }

    determineRoleAndRedirect();
  }, [courseId, router]);

  return null;
}
