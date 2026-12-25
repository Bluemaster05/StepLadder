import { redirect } from 'next/navigation';
import { routeId } from '@/lib/coursePaths';
import { findAssignmentPath } from '@/lib/redirectPaths';
import { serverLookup } from '@/lib/server/serverLookup';
import { AssignmentRedirect } from '../../RedirectContainers';

/** /assignments/:id: opens the assignment in the section for the user's role in its course. */
export default async function LegacyAssignmentRedirectPage({ params }: { params: Promise<{ id: string }> }) {
  const assignmentId = routeId((await params).id);
  if (assignmentId === null) redirect('/not-found');
  const path = await findAssignmentPath(serverLookup, assignmentId);
  if (path) redirect(path);
  return <AssignmentRedirect assignmentId={assignmentId} />;
}
