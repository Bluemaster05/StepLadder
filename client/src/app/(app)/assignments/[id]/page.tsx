"use client";

import { useParams } from "next/navigation";
import { RedirectError } from "@/app/components/load-error";
import { getAssignmentById } from "@/lib/api/assignments.api";
import { getCourseById } from "@/lib/api/courses.api";
import { isRefused } from "@/lib/api/errorMessage";
import { required } from "@/lib/api/required";
import { routeId } from "@/lib/hooks/useCourseRouteGuard";
import { useRedirect } from "@/lib/hooks/useRedirect";

/** /assignments/:id: opens the assignment in the section for the user's role in its course. */
export default function LegacyAssignmentRedirectPage() {
  const params = useParams();
  const assignmentId = routeId(params?.id);

  const redirect = useRedirect(String(assignmentId), async () => {
    if (assignmentId === null) return "/not-found";
    const assignment = await getAssignmentById(assignmentId);
    if (!assignment.success && !isRefused(assignment.error.code)) required(assignment);
    const courseId = assignment.data?.course?.id;
    if (courseId === undefined) return "/not-found";
    const course = required(await getCourseById(courseId));
    const role = (course?.role ?? "").toUpperCase();
    const section = role === "TEACHER" ? "teacher" : role === "TEACHING_ASSISTANT" ? "ta" : "student";
    return `/${section}/courses/${courseId}/assignments/${assignmentId}`;
  });

  return <RedirectError {...redirect} />;
}
