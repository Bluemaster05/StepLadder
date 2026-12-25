import { redirect } from 'next/navigation';

/** The progress overview's old address. */
export default async function TaGradeOverviewRedirect({
  params,
}: {
  params: Promise<{ courseId: string; assignmentId: string }>;
}) {
  const { courseId, assignmentId } = await params;
  redirect(`/ta/courses/${courseId}/assignments/${assignmentId}/progress-overview`);
}
