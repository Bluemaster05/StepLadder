import { redirect } from 'next/navigation';
import { labRunHref } from '@/app/components/playground/types';

/** Runs now open in the lab's Runner tab; old links land there. */
export default async function TeacherLabRunPage({
  params,
}: {
  params: Promise<{ labId: string; runId: string }>;
}) {
  const { labId, runId } = await params;
  redirect(labRunHref(Number(labId), Number(runId)));
}
