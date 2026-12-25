import { redirect } from 'next/navigation';
import { findCoursesPath } from '@/lib/redirectPaths';
import { serverLookup } from '@/lib/server/serverLookup';
import { CoursesRedirect } from '../../RedirectContainers';

/** /ta/courses: the course opened last, of those they TA. */
export default async function TaCoursesRedirectPage() {
  const path = await findCoursesPath(serverLookup, 'ta');
  if (path) redirect(path);
  return <CoursesRedirect section="ta" />;
}
