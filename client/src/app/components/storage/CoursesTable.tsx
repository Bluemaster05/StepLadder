import styles from '@/app/components/grading-runs/grading-runs.module.css';
import { Pager, usePagedList } from '@/app/components/pager';
import storageStyles from './storage.module.css';
import { formatBytes, STORAGE_PAGE_SIZE, type StorageCourseDto } from './types';

export interface CoursesTableProps {
  courses: StorageCourseDto[];
  showTeacher: boolean;
}

/** Files in each course: submissions, activity logs, attachments and grader zips. */
export function CoursesTable({ courses, showTeacher }: CoursesTableProps) {
  const { pageItems, pager, listRef } = usePagedList(courses, { pageSize: STORAGE_PAGE_SIZE });

  if (courses.length === 0) return <div className={styles.emptyState}>No courses.</div>;
  return (
    <>
      <div className={styles.tableWrapper} ref={listRef}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">Course</th>
              <th scope="col" className={storageStyles.numeric}>
                Submissions
              </th>
              <th scope="col" className={storageStyles.numeric}>
                Activity logs
              </th>
              <th scope="col" className={storageStyles.numeric}>
                Attachments
              </th>
              <th scope="col" className={storageStyles.numeric}>
                Grader zips
              </th>
              <th scope="col" className={storageStyles.numeric}>
                Total
              </th>
            </tr>
          </thead>
          <tbody>
            {pageItems.map((course) => (
              <tr key={course.id}>
                <td data-label="Course">
                  <span className={styles.cellMain}>{course.title}</span>
                  {showTeacher && course.teacherName && <span className={styles.cellSub}>{course.teacherName}</span>}
                </td>
                <td data-label="Submissions" className={storageStyles.numeric}>
                  {formatBytes(course.submissionsBytes)}
                </td>
                <td data-label="Activity logs" className={storageStyles.numeric}>
                  {formatBytes(course.activityLogsBytes)}
                </td>
                <td data-label="Attachments" className={storageStyles.numeric}>
                  {formatBytes(course.attachmentsBytes)}
                </td>
                <td data-label="Grader zips" className={storageStyles.numeric}>
                  {formatBytes(course.gradingFilesBytes)}
                </td>
                <td data-label="Total" className={storageStyles.numeric}>
                  <span className={styles.cellMain}>{formatBytes(course.totalBytes)}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pager {...pager} label="Course pages" />
    </>
  );
}
