'use client';

import { Suspense, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useCourseGrader } from '@/lib/hooks/useCourseGrader';
import { useStudentCards } from '@/lib/hooks/useStudentCards';
import { taGraderSimilarity, teacherGraderSimilarity } from '@/app/(app)/_similarity/GraderSimilarityContainer';
import { CourseGraderView } from '@/app/components/course-grader';
import { useSubmissionFilesModal } from '@/app/(app)/ZipBrowserModalContainer';

export default function CourseGraderPage() {
  return (
    <Suspense fallback={null}>
      <CourseGraderContainer />
    </Suspense>
  );
}

function CourseGraderContainer() {
  const params = useParams();
  const router = useRouter();
  const courseId = params?.id ? Number(params.id) : 1;
  const { course, isMissing, assignments, headerLoading, queue } = useCourseGrader(courseId);
  const role = course?.role?.toUpperCase();
  const { onBrowseFiles, filesModal } = useSubmissionFilesModal();
  const studentCards = useStudentCards(role === 'TEACHING_ASSISTANT' ? 'ta' : 'teacher');

  // Only teachers and TAs can use the course grader
  useEffect(() => {
    if (isMissing) router.replace('/not-found');
    else if (role === 'STUDENT') router.replace(`/student/courses/${courseId}`);
  }, [isMissing, role, courseId, router]);

  if (isMissing || role === 'STUDENT') return null;

  return (
    <>
      <CourseGraderView
        course={course}
        assignments={assignments}
        headerLoading={headerLoading} queue={queue}
        studentCards={role === undefined ? undefined : studentCards}
        similarity={
          role === undefined
            ? undefined
            : role === 'TEACHING_ASSISTANT'
              ? taGraderSimilarity
              : teacherGraderSimilarity
        }
        gradingRunsHref={
          role === undefined
            ? undefined
            : role === 'TEACHING_ASSISTANT'
              ? '/ta/grading-runs'
              : '/teacher/grading-runs'
        }
        onBrowseFiles={onBrowseFiles}
      />
      {filesModal}
    </>
  );
}
