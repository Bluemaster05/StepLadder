import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ConflictException } from '@nestjs/common';
import {
  ARCHIVED_COURSE_MESSAGE,
  assertCourseNotArchived,
} from './archivedCourse';
import { GradeOverridesService } from '../grade-overrides/grade-overrides.service';
import { AssignmentAttachmentsService } from '../assignments/attachments/assignment-attachments.service';
import { LabStepsService } from '../labs/lab-steps.service';
import { GraderQueueService } from '../grader-queue/grader-queue.service';
import { Course } from './entities/course.entity';
import { Assignment } from '../assignments/entities/assignment.entity';
import { Step } from '../steps/entities/step.entity';
import { Solution } from '../submissions/entities/solution.entity';
import { AssignmentAttachment } from '../assignments/entities/assignment-attachment.entity';
import { Lab } from '../labs/entities/lab.entity';
import { Role } from '../users/enums/role.enum';
import { type JwtPayload } from '../common/types/JwtPayload.interface';
import {
  asEntityManager,
  createMockEntityManager,
  type MockEntityManager,
} from '../test-utils/mock-entity-manager';
import { stub } from '../test-utils/stub';
import { type StepCompletionService } from '../submissions/step-completion.service';
import { type NotificationsService } from '../notifications/notifications.service';
import { type AssignmentsService } from '../assignments/assignments.service';
import { type GraderConfigsService } from '../grader-configs/grader-configs.service';
import { type StepsService } from '../steps/steps.service';
import { type GradingTypeService } from '../grading-type/grading-type.service';
import type { EventNotificationsService } from '../notifications/event-notifications.service';

const teacher: JwtPayload = {
  id: 2,
  email: 'teacher@test.local',
  roles: [Role.TEACHER],
};

function archivedCourse() {
  return Object.assign(new Course(), {
    id: 1,
    title: 'Archived Course',
    archivedAt: new Date('2026-12-01T00:00:00.000Z'),
  });
}

describe('assertCourseNotArchived', () => {
  it('allows active or null courses', () => {
    expect(() => assertCourseNotArchived(null)).not.toThrow();
    expect(() => assertCourseNotArchived(undefined)).not.toThrow();
    expect(() => assertCourseNotArchived({ archivedAt: null })).not.toThrow();
  });

  it('throws 409 Conflict when the course is archived', () => {
    expect(() => assertCourseNotArchived(archivedCourse())).toThrow(
      new ConflictException(ARCHIVED_COURSE_MESSAGE),
    );
  });
});

describe('archived course enforcement across services', () => {
  let em: MockEntityManager;

  beforeEach(() => {
    em = createMockEntityManager();
  });

  describe('GradeOverridesService', () => {
    let service: GradeOverridesService;
    let evaluateStepCompletion: ReturnType<typeof vi.fn>;

    beforeEach(() => {
      evaluateStepCompletion = vi.fn();
      service = new GradeOverridesService(
        asEntityManager(em),
        stub<StepCompletionService>({ evaluateStepCompletion }),
        stub<NotificationsService>({ notifyAssignmentGraded: vi.fn() }),
        stub<EventNotificationsService>({}),
      );
    });

    it('rejects setting or clearing a step override on an archived course', async () => {
      const assignment = Object.assign(new Assignment(), {
        id: 4,
        course: archivedCourse(),
      });
      const step = Object.assign(new Step(), {
        id: 10,
        points: 10,
        assignment,
      });
      const solution = Object.assign(new Solution(), { id: 20, step });
      em.findOne.mockResolvedValue(solution);

      await expect(service.setForStep(10, 7, 8, teacher)).rejects.toThrow(
        ARCHIVED_COURSE_MESSAGE,
      );
      await expect(service.clearForStep(10, 7)).rejects.toThrow(
        ARCHIVED_COURSE_MESSAGE,
      );
      expect(em.flush).not.toHaveBeenCalled();
      expect(evaluateStepCompletion).not.toHaveBeenCalled();
    });

    it('rejects setting or clearing an assignment override on an archived course', async () => {
      const assignment = Object.assign(new Assignment(), {
        id: 4,
        course: archivedCourse(),
      });
      em.findOneOrFail.mockResolvedValue(assignment);
      em.findOne.mockResolvedValue(assignment);

      await expect(service.setForAssignment(4, 7, 15, teacher)).rejects.toThrow(
        ARCHIVED_COURSE_MESSAGE,
      );
      await expect(service.clearForAssignment(4, 7)).rejects.toThrow(
        ARCHIVED_COURSE_MESSAGE,
      );
      expect(em.upsert).not.toHaveBeenCalled();
      expect(em.nativeDelete).not.toHaveBeenCalled();
    });
  });

  describe('AssignmentAttachmentsService', () => {
    let service: AssignmentAttachmentsService;
    let assignment: Assignment;

    beforeEach(() => {
      assignment = Object.assign(new Assignment(), {
        id: 4,
        course: archivedCourse(),
      });
      service = new AssignmentAttachmentsService(
        asEntityManager(em),
        stub<AssignmentsService>({
          findOne: vi.fn().mockResolvedValue(assignment),
          isCourseStaff: vi.fn().mockResolvedValue(true),
        }),
      );
    });

    it('rejects adding a file, adding a link, or removing an attachment on an archived course', async () => {
      const file = stub<Express.Multer.File>({
        originalname: 'handout.pdf',
        size: 100,
      });
      await expect(service.add(4, file, teacher)).rejects.toThrow(
        ARCHIVED_COURSE_MESSAGE,
      );
      await expect(
        service.addLink(4, { url: 'https://example.com' }, teacher),
      ).rejects.toThrow(ARCHIVED_COURSE_MESSAGE);

      em.findOne.mockResolvedValue(
        Object.assign(new AssignmentAttachment(), { id: 9, step: null }),
      );
      await expect(service.remove(4, 9, teacher)).rejects.toThrow(
        ARCHIVED_COURSE_MESSAGE,
      );
      expect(em.flush).not.toHaveBeenCalled();
    });
  });

  describe('LabStepsService', () => {
    let service: LabStepsService;
    let configsUpdate: ReturnType<typeof vi.fn>;

    beforeEach(() => {
      configsUpdate = vi.fn();
      service = new LabStepsService(
        asEntityManager(em),
        stub<GraderConfigsService>({ update: configsUpdate }),
        stub<StepsService>({}),
        stub<GradingTypeService>({}),
      );
    });

    it('rejects saving a lab to a step or assignment in an archived course', async () => {
      const lab = Object.assign(new Lab(), {
        id: 5,
        graderFileName: 'lab.zip',
      });
      const archivedAssignment = Object.assign(new Assignment(), {
        id: 4,
        course: archivedCourse(),
      });
      const archivedStep = Object.assign(new Step(), {
        id: 10,
        assignment: archivedAssignment,
      });

      em.findOne.mockResolvedValueOnce(lab).mockResolvedValueOnce(archivedStep);
      await expect(
        service.save(5, teacher, {
          target: 'existing',
          stepId: 10,
          config: 'existing',
          configId: 1,
        }),
      ).rejects.toThrow(ARCHIVED_COURSE_MESSAGE);

      em.findOne
        .mockResolvedValueOnce(lab)
        .mockResolvedValueOnce(archivedAssignment);
      await expect(
        service.save(5, teacher, {
          target: 'new',
          assignmentId: 4,
          config: 'existing',
          configId: 1,
        }),
      ).rejects.toThrow(ARCHIVED_COURSE_MESSAGE);

      expect(configsUpdate).not.toHaveBeenCalled();
    });
  });

  describe('GraderQueueService', () => {
    it('disables grade overrides in detail for archived courses', async () => {
      const row = {
        solution_id: 1,
        step_id: 3,
        step_order: 1,
        step_title: 'Step 1',
        step_points: 10,
        grading_type: 'MANUAL',
        assignment_id: 2,
        assignment_title: 'HW1',
        course_id: 1,
        course_title: 'Archived Course',
        course_archived_at: '2026-12-01T00:00:00.000Z',
        student_id: 7,
        student_name: 'Jane Doe',
        student_email: 'jane@test.local',
        attempt_count: 1,
        grade_override: null,
        latest_id: 30,
        grade: 8,
        status: 'GRADED',
        grading_error: null,
        created_at: '2026-12-01T00:00:00.000Z',
        grading_queued_at: null,
        grading_started_at: null,
        grading_finished_at: null,
        is_staff_submission: false,
      };
      const execute = vi
        .fn()
        .mockResolvedValueOnce([row])
        .mockResolvedValueOnce([row])
        .mockResolvedValueOnce([{ id: 3, order: 1, title: 'Step 1' }]);
      const forked = createMockEntityManager();
      forked.find.mockResolvedValue([]);
      const queueEm = Object.assign(em, {
        execute,
        fork: vi.fn().mockReturnValue(asEntityManager(forked)),
      });
      const queueServiceWithEm = new GraderQueueService(
        asEntityManager(queueEm),
        stub<StepsService>({
          findOneForUser: vi
            .fn()
            .mockResolvedValue(Object.assign(new Step(), { id: 3 })),
        }),
      );

      const detail = await queueServiceWithEm.detail(teacher, 1);
      expect(detail.canOverrideGrade).toBe(false);
    });
  });
});
