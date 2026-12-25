import { Injectable } from '@nestjs/common';
import { EntityManager } from '@mikro-orm/postgresql';
import { PROGRESS_FIELDS } from '../assignments/assignments.service';
import { openToStudents } from '../assignments/assignment-opening.rule';
import { Assignment } from '../assignments/entities/assignment.entity';
import { exportFileName } from '../common/functions/exportFileName';
import { type CsvValue, toCsv } from '../common/functions/toCsv';
import { JwtPayload } from '../common/types/JwtPayload.interface';
import { CoursesService } from '../courses/courses.service';
import { CourseMembership } from '../courses/entities/course-membership.entity';
import { CourseMembershipRole } from '../courses/enums/course-membership-role.enum';
import { AssignmentGradeOverride } from '../grade-overrides/entities/assignment-grade-override.entity';
import { Step } from '../steps/entities/step.entity';
import { isSolutionComplete } from '../steps/step-completion.rule';
import { stepGrade } from '../steps/step-grade.rule';
import { Solution } from '../submissions/entities/solution.entity';
import { byName } from '../users/entities/user.entity';

interface AssignmentGrades {
  totalPoints: number;
  /** By student. A student with nothing graded isn't in it. */
  grades: Map<number, number>;
}

@Injectable()
export class GradeExportService {
  constructor(
    private readonly em: EntityManager,
    private readonly courses: CoursesService,
  ) {}

  /** The grades of everyone taking a course, for the teacher who owns it. */
  async export(
    courseId: number,
    user: JwtPayload,
  ): Promise<{ fileName: string; csv: string }> {
    const { course } = await this.courses.findCourseEntity(courseId, user);
    const memberships = await this.em.find(
      CourseMembership,
      { course: courseId, role: CourseMembershipRole.STUDENT },
      { populate: ['user'], orderBy: byName().map((key) => ({ user: key })) },
    );
    const students = memberships.map((membership) => membership.user);
    const studentIds = students.map((student) => student.id);
    // Only what students can see, so the totals match theirs
    const assignments = await this.em.find(
      Assignment,
      { course: courseId, ...openToStudents() },
      { orderBy: { id: 'asc' }, fields: ['title'] },
    );

    // One at a time, so a big course's submissions aren't all in memory together
    const columns: (AssignmentGrades & { title: string })[] = [];
    for (const { id, title } of assignments) {
      columns.push({ title, ...(await this.gradesOf(id, studentIds)) });
    }

    const coursePoints = columns.reduce((sum, c) => sum + c.totalPoints, 0);
    const header = [
      'Last name',
      'First name',
      'Email',
      ...columns.map((c) => `${c.title} (${c.totalPoints} pts)`),
      `Total (${coursePoints} pts)`,
    ];
    const rows = students.map((student): CsvValue[] => {
      const grades = columns.map((c) => c.grades.get(student.id) ?? null);
      const total = grades.some((grade) => grade !== null)
        ? grades.reduce<number>((sum, grade) => sum + (grade ?? 0), 0)
        : null;
      return [
        student.lastName,
        student.firstName,
        student.email,
        ...grades,
        total,
      ];
    });
    return {
      fileName: exportFileName(`${course.title} grades`, '.csv'),
      csv: toCsv([header, ...rows]),
    };
  }

  private async gradesOf(
    assignmentId: number,
    studentIds: number[],
  ): Promise<AssignmentGrades> {
    // Its own entity manager, so what it loads can be freed before the next assignment
    const em = this.em.fork();
    const steps = await em.find(Step, {
      assignment: assignmentId,
      isDraft: false,
    });
    const stepById = new Map(steps.map((step) => [step.id, step]));
    const solutions = await em.find(
      Solution,
      { step: { $in: [...stepById.keys()] }, user: { $in: studentIds } },
      { populate: ['submissions'], fields: PROGRESS_FIELDS },
    );
    const overrides = await em.find(AssignmentGradeOverride, {
      assignment: assignmentId,
      user: { $in: studentIds },
    });

    const grades = new Map<number, number>();
    for (const solution of solutions) {
      const step = stepById.get(solution.step.id);
      if (!step) continue;
      const { grade } = stepGrade(
        step,
        solution,
        solution.submissions.getItems(),
        isSolutionComplete(step, solution),
      );
      if (grade === null) continue;
      const studentId = solution.user.id;
      grades.set(studentId, (grades.get(studentId) ?? 0) + grade);
    }
    // An override replaces the sum of the steps
    for (const override of overrides) {
      grades.set(override.user.id, override.grade);
    }
    return {
      totalPoints: steps.reduce((sum, step) => sum + (step.points ?? 0), 0),
      grades,
    };
  }
}
