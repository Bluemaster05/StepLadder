"use client";

import { useParams } from "next/navigation";
import { RedirectError } from "@/app/components/load-error";
import { getProfile } from "@/lib/api/auth.api";
import { getCourseById } from "@/lib/api/courses.api";
import { isRefused } from "@/lib/api/errorMessage";
import { required } from "@/lib/api/required";
import { useRedirect } from "@/lib/hooks/useRedirect";
import { isStaffAccount } from "@/lib/routeAccess";

/** /courses/:id: opens the course in the section for the user's role in it. */
export default function CourseIdRedirectPage() {
  const params = useParams();
  const courseId = params?.id ? Number(params.id) : 1;

  const redirect = useRedirect(String(courseId), async () => {
    const [profileRes, courseRes] = await Promise.all([getProfile(), getCourseById(courseId)]);
    // Refused is an answer: that section's own check sends them to not-found
    if (!courseRes.success && !isRefused(courseRes.error.code)) required(courseRes);

    const role = courseRes.success ? courseRes.data?.role?.toUpperCase() : undefined;
    let section = "student";
    if (role === "TEACHER") section = "teacher";
    else if (role === "TEACHING_ASSISTANT") section = "ta";
    else if (!role && profileRes.success && profileRes.data && isStaffAccount(profileRes.data.roles)) {
      section = "teacher";
    }
    return `/${section}/courses/${courseId}`;
  });

  return <RedirectError {...redirect} />;
}
