"use client";

import { useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import { getAssignmentById } from "@/lib/api/assignments.api";
import { getCourseById } from "@/lib/api/courses.api";
import { routeId } from "@/lib/hooks/useCourseRouteGuard";

/** /assignments/:id: opens the assignment in the section for the user's role in its course. */
export default function LegacyAssignmentRedirectPage() {
  const params = useParams();
  const router = useRouter();
  const assignmentId = routeId(params?.id);

  useEffect(() => {
    let cancelled = false;
    async function findDestination(): Promise<string> {
      if (assignmentId === null) return "/not-found";
      const assignment = await getAssignmentById(assignmentId);
      const courseId = assignment.success ? assignment.data?.course?.id : undefined;
      if (courseId === undefined) return "/not-found";
      const course = await getCourseById(courseId);
      const role = course.success ? (course.data?.role ?? "").toUpperCase() : "";
      const section =
        role === "TEACHER" ? "teacher" : role === "TEACHING_ASSISTANT" ? "ta" : "student";
      return `/${section}/courses/${courseId}/assignments/${assignmentId}`;
    }

    findDestination()
      .catch(() => "/not-found")
      .then((destination) => {
        if (!cancelled) router.replace(destination);
      });
    return () => {
      cancelled = true;
    };
  }, [assignmentId, router]);

  return null;
}
