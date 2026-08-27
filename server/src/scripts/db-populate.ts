// import 'reflect-metadata';
// import { NestFactory } from '@nestjs/core';
// import { EntityManager, MikroORM, RequestContext } from '@mikro-orm/core';
// import { AppModule } from '../app.module';
// import { UsersService } from '../users/users.service';
// import { CoursesService } from '../courses/courses.service';
// import { AssignmentsService } from '../assignments/assignments.service';
// import { StepsService } from '../steps/steps.service';
// import { SubmissionsService } from '../submissions/submissions.service';
// import { GradingType } from '../grading-type/entities/grading-type.entity';
// import { SubmissionType } from '../submission-type/entities/submission-type.entity';
// import { GradingTypeEnum } from '../grading-type/enums/gradingType.enum';
// import { SubmissionTypeEnum } from '../submission-type/enums/SubmissionType.enum';
// import { User } from '../users/entities/user.entity';
// import { Course } from '../courses/entities/course.entity';
// import { Assignment } from '../assignments/entities/assignment.entity';
// import { Step } from '../steps/entities/step.entity';
// import { Submission } from '../submissions/entities/submission.entity';
// import { Semester } from '../courses/enums/semester.enum';

// async function seedEnumTables(em: EntityManager) {
//   const gradingTypes: GradingType[] = [];
//   for (const type of Object.values(GradingTypeEnum)) {
//     let gradingType = await em.findOne(GradingType, { type });
//     if (!gradingType) {
//       gradingType = em.create(GradingType, { type });
//       em.persist(gradingType);
//       await em.flush();
//     }
//     gradingTypes.push(gradingType);
//   }

//   const submissionTypes: SubmissionType[] = [];
//   for (const type of Object.values(SubmissionTypeEnum)) {
//     let submissionType = await em.findOne(SubmissionType, { type });
//     if (!submissionType) {
//       submissionType = em.create(SubmissionType, { type });
//       em.persist(submissionType);
//       await em.flush();
//     }
//     submissionTypes.push(submissionType);
//   }

//   return { gradingTypes, submissionTypes };
// }

// async function bootstrap() {
//   const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn', 'log'] });

//   try {
//     const orm = app.get(MikroORM);
//     const em = orm.em.fork();
//     const usersService = app.get(UsersService);
//     const coursesService = app.get(CoursesService);
//     const assignmentsService = app.get(AssignmentsService);
//     const stepsService = app.get(StepsService);
//     const submissionsService = app.get(SubmissionsService);

//     await RequestContext.create(orm.em, async () => {
//       const { gradingTypes, submissionTypes } = await seedEnumTables(em);

//       const defaultUsers = [
//         { email: 'student1@example.com', hashedPassword: 'password123' },
//         { email: 'student2@example.com', hashedPassword: 'password123' },
//         { email: 'instructor@example.com', hashedPassword: 'password123' },
//       ];

//       const users: User[] = [];
//       for (const seedUser of defaultUsers) {
//         let user = await em.findOne(User, { email: seedUser.email });
//         if (!user) {
//           user = await usersService.create(seedUser);
//         }
//         users.push(user);
//       }

//       const defaultCourses = [
//         { title: 'Intro to Web Services', sequence_number: 1, semester: Semester.Fall, year: 2026 },
//         { title: 'API Design Patterns', sequence_number: 2, semester: Semester.Winter, year: 2026 },
//       ];

//       const courses: Course[] = [];
//       for (const seedCourse of defaultCourses) {
//         let course = await em.findOne(Course, {
//           title: seedCourse.title,
//           semester: seedCourse.semester,
//           year: seedCourse.year,
//         });

//         if (!course) {
//           course = await coursesService.create(seedCourse);
//         }

//         courses.push(course);
//       }

//       const defaultAssignments = [
//         {
//           title: 'Build a Basic CRUD API',
//           due_date: new Date('2026-10-01T00:00:00.000Z'),
//           course_id: courses[0].id,
//         },
//         {
//           title: 'Design a Versioned API',
//           due_date: new Date('2026-11-01T00:00:00.000Z'),
//           course_id: courses[1].id,
//         },
//       ];

//       const assignments: Assignment[] = [];
//       for (const seedAssignment of defaultAssignments) {
//         let assignment = await em.findOne(Assignment, {
//           title: seedAssignment.title,
//           course: seedAssignment.course_id,
//         });

//         if (!assignment) {
//           assignment = await assignmentsService.create(seedAssignment);
//         }

//         assignments.push(assignment);
//       }

//       const defaultSteps = [
//         {
//           title: 'Step 1',
//           step_html: '<p>Implement GET and POST endpoints.</p>',
//           points: 25,
//           submission_type_id: submissionTypes[0].id,
//           grading_type_id: gradingTypes[0].id,
//           assignment_id: assignments[0].id,
//         },
//         {
//           title: 'Step 2',
//           step_html: '<p>Add validation and error handling.</p>',
//           points: 30,
//           submission_type_id: submissionTypes[1].id,
//           grading_type_id: gradingTypes[1].id,
//           assignment_id: assignments[0].id,
//         },
//         {
//           title: 'Step 3',
//           step_html: '<p>Write API documentation.</p>',
//           points: 20,
//           submission_type_id: submissionTypes[0].id,
//           grading_type_id: gradingTypes[0].id,
//           assignment_id: assignments[1].id,
//         },
//       ];

//       const steps: Step[] = [];
//       for (const seedStep of defaultSteps) {
//         let step = await em.findOne(Step, {
//           assignment: seedStep.assignment_id,
//           points: seedStep.points,
//         });

//         if (!step) {
//           step = await stepsService.create(seedStep);
//         }

//         steps.push(step);
//       }

//       const defaultSubmissions = [
//         { content: 'My API implementation is complete.', user_id: users[0].id, step_id: steps[0].id },
//         { content: 'Added robust validation with class-validator.', user_id: users[1].id, step_id: steps[1].id },
//         { content: 'Uploaded docs and examples.', user_id: users[0].id, step_id: steps[2].id },
//       ];

//       for (const seedSubmission of defaultSubmissions) {
//         const existing = await em.findOne(Submission, {
//           user: seedSubmission.user_id,
//           step: seedSubmission.step_id,
//         } as any);

//         if (!existing) {
//           await submissionsService.create(seedSubmission);
//         }
//       }

         
//     });
//   } catch (error) {
//     console.error('Database population failed:', error);
//     process.exitCode = 1;
//   } finally {
//     await app.close();
//   }
// }

// void bootstrap();
