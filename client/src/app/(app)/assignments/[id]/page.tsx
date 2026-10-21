"use client";

import { useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import { getAssignmentById } from "@/lib/api/assignments.api";
import { getProfile } from "@/lib/api/auth.api";
import { isStaffAccount } from "@/lib/routeAccess";

export default function LegacyAssignmentRedirectPage() {
  const params = useParams();
  const router = useRouter();
  const assignmentId = params?.id ? Number(params.id) : 1;

  useEffect(() => {
    async function determineRouteAndRedirect() {
      let rolePrefix = "student";
      let courseId = 1;

      try {
        const [assignRes, profileRes] = await Promise.all([
          getAssignmentById(assignmentId).catch(() => ({ success: false, data: null })),
          getProfile().catch(() => ({ success: false, data: null })),
        ]);

        if (assignRes.success && assignRes.data) {
          if (assignRes.data.course?.id) {
            courseId = assignRes.data.course.id;
          }
        }

        if (profileRes.success && profileRes.data && isStaffAccount(profileRes.data.roles)) {
          rolePrefix = "teacher";
        }
      } catch {}

      router.replace(`/${rolePrefix}/courses/${courseId}/assignments/${assignmentId}`);
    }

    determineRouteAndRedirect();
  }, [assignmentId, router]);

  return null;
}
