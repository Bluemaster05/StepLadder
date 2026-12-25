import { describe, expect, it } from 'vitest';
import { findAssignmentPath, findCoursePath, findCoursesPath, type RedirectLookup } from './redirectPaths';

const course = (id: number, role: 'TEACHER' | 'TEACHING_ASSISTANT' | 'STUDENT') => ({
  id,
  title: `Course ${id}`,
  createdAt: '2026-08-01T00:00:00.000Z',
  updatedAt: '2026-08-01T00:00:00.000Z',
  archivedAt: null,
  teacher_id: 5,
  role,
});
const COURSES = [course(4, 'STUDENT'), course(7, 'TEACHING_ASSISTANT')];

const lookup = (overrides: Partial<RedirectLookup> = {}): RedirectLookup => ({
  courses: () => Promise.resolve(COURSES),
  course: (id) => Promise.resolve(COURSES.find((c) => c.id === id) ?? null),
  assignment: () => Promise.resolve(null),
  ...overrides,
});

describe('findCoursesPath', () => {
  it('opens the first course, or the first one in a section', async () => {
    expect(await findCoursesPath(lookup())).toBe('/student/courses/4');
    expect(await findCoursesPath(lookup(), 'ta')).toBe('/ta/courses/7');
  });

  it('opens a dashboard when there is no such course', async () => {
    expect(await findCoursesPath(lookup(), 'teacher')).toBe('/teacher/dashboard');
    expect(await findCoursesPath(lookup({ courses: () => Promise.resolve([]) }), 'ta')).toBe('/student/dashboard');
    expect(await findCoursesPath(lookup({ courses: () => Promise.resolve([]) }))).toBe('/dashboard');
  });

  it("has no answer when the API didn't give one", async () => {
    expect(await findCoursesPath(lookup({ courses: () => Promise.resolve(null) }))).toBeNull();
  });
});

describe('findCoursePath and findAssignmentPath', () => {
  it('use the section for the role in that course', async () => {
    expect(await findCoursePath(lookup(), 7)).toBe('/ta/courses/7');
    expect(await findCoursePath(lookup(), 99)).toBeNull();
    const assignment = {
      id: 9,
      title: 'Loops',
      course: { id: 7 },
    } as Awaited<ReturnType<RedirectLookup['assignment']>>;
    expect(await findAssignmentPath(lookup({ assignment: () => Promise.resolve(assignment) }), 9)).toBe(
      '/ta/courses/7/assignments/9'
    );
    expect(await findAssignmentPath(lookup(), 9)).toBeNull();
  });
});
