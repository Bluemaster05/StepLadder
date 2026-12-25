import { redirect } from 'next/navigation';
import { routeId } from '@/lib/coursePaths';
import { findCoursePath } from '@/lib/redirectPaths';
import { serverLookup } from '@/lib/server/serverLookup';
import { CourseRedirect } from '../../RedirectContainers';

/** /courses/:id: opens the course in the section for the user's role in it. */
export default async function CourseIdRedirectPage({ params }: { params: Promise<{ id: string }> }) {
  const courseId = routeId((await params).id);
  if (courseId === null) redirect('/not-found');
  const path = await findCoursePath(serverLookup, courseId);
  if (path) redirect(path);
  return <CourseRedirect courseId={courseId} />;
}
