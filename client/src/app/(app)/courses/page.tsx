import { redirect } from 'next/navigation';
import { findCoursesPath } from '@/lib/redirectPaths';
import { serverLookup } from '@/lib/server/serverLookup';
import { CoursesRedirect } from '../RedirectContainers';

/** /courses: the course opened last. */
export default async function CoursesRedirectPage() {
  const path = await findCoursesPath(serverLookup);
  if (path) redirect(path);
  return <CoursesRedirect />;
}
