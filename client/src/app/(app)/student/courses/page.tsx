import { redirect } from 'next/navigation';
import { findCoursesPath } from '@/lib/redirectPaths';
import { serverLookup } from '@/lib/server/serverLookup';
import { CoursesRedirect } from '../../RedirectContainers';

/** /student/courses: the course opened last, of those they take. */
export default async function StudentCoursesRedirectPage() {
  const path = await findCoursesPath(serverLookup, 'student');
  if (path) redirect(path);
  return <CoursesRedirect section="student" />;
}
