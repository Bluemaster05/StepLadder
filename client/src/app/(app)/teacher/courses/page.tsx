import { redirect } from 'next/navigation';
import { findCoursesPath } from '@/lib/redirectPaths';
import { serverLookup } from '@/lib/server/serverLookup';
import { CoursesRedirect } from '../../RedirectContainers';

/** /teacher/courses: the course opened last, of those they teach. */
export default async function TeacherCoursesRedirectPage() {
  const path = await findCoursesPath(serverLookup, 'teacher');
  if (path) redirect(path);
  return <CoursesRedirect section="teacher" />;
}
