import { redirect } from 'next/navigation';

/** The progress overview's old address. */
export default async function TeacherGradeOverviewRedirect({
  params,
}: {
  params: Promise<{ courseId: string; assignmentId: string }>;
}) {
  const { courseId, assignmentId } = await params;
  redirect(`/teacher/courses/${courseId}/assignments/${assignmentId}/progress-overview`);
}
