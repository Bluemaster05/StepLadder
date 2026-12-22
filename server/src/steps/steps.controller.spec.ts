import { Test, TestingModule } from '@nestjs/testing';
import { StepsController } from './steps.controller';
import { StepsService } from './steps.service';
import { Role } from '../users/enums/role.enum';
import { type JwtPayload } from '../common/types/JwtPayload.interface';
import { CreateStepDto } from './dto/create-step.dto';
import { UpdateStepDto } from './dto/update-step.dto';
import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import { ZipUploadInterceptor } from '../common/uploads/zip-upload.interceptor';

describe('StepsController', () => {
  let controller: StepsController;

  const mockUser: JwtPayload = {
    id: 1,
    email: 'student@example.com',
    roles: [Role.STUDENT],
  };

  const mockTeacher: JwtPayload = {
    id: 2,
    email: 'teacher@example.com',
    roles: [Role.TEACHER],
  };

  const mockStepsService = {
    create: vi.fn(),
    findAll: vi.fn(),
    findOne: vi.fn(),
    findOneForUser: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
    getStepProgress: vi.fn(),
    completeStep: vi.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [StepsController],
      providers: [
        {
          provide: StepsService,
          useValue: mockStepsService,
        },
      ],
    })
      // Reads uploads; the handlers are called directly here
      .overrideInterceptor(ZipUploadInterceptor)
      .useValue({})
      .compile();

    controller = module.get<StepsController>(StepsController);
    vi.clearAllMocks();
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('complete', () => {
    it('should successfully complete a step for the current student', async () => {
      const stepId = 42;
      const expectedResult = { success: true, isComplete: true };
      mockStepsService.completeStep.mockResolvedValue(expectedResult);

      const result = await controller.complete(stepId, mockUser);

      expect(mockStepsService.completeStep).toHaveBeenCalledWith(
        stepId,
        mockUser,
      );
      expect(result).toEqual(expectedResult);
    });

    it('should propagate ConflictException if step requires submission or previous steps are incomplete', async () => {
      const stepId = 42;
      mockStepsService.completeStep.mockRejectedValue(
        new ConflictException(
          'You must complete previous steps before completing this step',
        ),
      );

      await expect(controller.complete(stepId, mockUser)).rejects.toThrow(
        ConflictException,
      );
      expect(mockStepsService.completeStep).toHaveBeenCalledWith(
        stepId,
        mockUser,
      );
    });

    it('should propagate ForbiddenException if user is not enrolled as student', async () => {
      const stepId = 42;
      mockStepsService.completeStep.mockRejectedValue(
        new ForbiddenException('Only enrolled students can complete steps'),
      );

      await expect(controller.complete(stepId, mockUser)).rejects.toThrow(
        ForbiddenException,
      );
      expect(mockStepsService.completeStep).toHaveBeenCalledWith(
        stepId,
        mockUser,
      );
    });

    it('should propagate NotFoundException if step does not exist', async () => {
      const stepId = 999;
      mockStepsService.completeStep.mockRejectedValue(
        new NotFoundException('Step with id 999 not found'),
      );

      await expect(controller.complete(stepId, mockUser)).rejects.toThrow(
        NotFoundException,
      );
      expect(mockStepsService.completeStep).toHaveBeenCalledWith(
        stepId,
        mockUser,
      );
    });
  });

  describe('findAll', () => {
    it('should return all steps for a given assignment', async () => {
      const assignmentId = 10;
      const mockSteps = [
        { id: 1, title: 'Step 1', order: 1 },
        { id: 2, title: 'Step 2', order: 2 },
      ];
      mockStepsService.findAll.mockResolvedValue(mockSteps);

      const result = await controller.findAll(assignmentId, mockUser);

      expect(mockStepsService.findAll).toHaveBeenCalledWith(
        mockUser,
        assignmentId,
      );
      expect(result).toEqual(mockSteps);
    });
  });

  describe('findOne', () => {
    it('should return a single step by ID', async () => {
      const stepId = 5;
      const mockStep = { id: 5, title: 'Step 5' };
      mockStepsService.findOneForUser.mockResolvedValue(mockStep);

      const result = await controller.findOne(stepId, mockUser);

      expect(mockStepsService.findOneForUser).toHaveBeenCalledWith(
        stepId,
        mockUser,
      );
      expect(result).toEqual(mockStep);
    });
  });

  describe('create', () => {
    it('should delegate step creation to stepsService', async () => {
      const createDto: CreateStepDto = {
        title: 'New Step',
        points: 10,
        submission_type_id: 1,
        grading_type_id: 1,
        assignment_id: 1,
      };
      const mockFile = {
        fieldname: 'file',
        originalname: 'test.zip',
        encoding: '7bit',
        mimetype: 'application/zip',
        buffer: Buffer.from('test'),
        size: 4,
      } as unknown as Express.Multer.File;
      const mockCreatedStep = { id: 1, ...createDto };
      mockStepsService.create.mockResolvedValue(mockCreatedStep);

      const result = await controller.create(createDto, mockTeacher, mockFile);

      expect(mockStepsService.create).toHaveBeenCalledWith(
        createDto,
        mockTeacher,
        mockFile,
      );
      expect(result).toEqual(mockCreatedStep);
    });
  });

  describe('update', () => {
    it('should delegate step update to stepsService', async () => {
      const stepId = 1;
      const updateDto: UpdateStepDto = { title: 'Updated Title' };
      const mockFile = {
        fieldname: 'file',
        originalname: 'test.zip',
        encoding: '7bit',
        mimetype: 'application/zip',
        buffer: Buffer.from('test'),
        size: 4,
      } as unknown as Express.Multer.File;
      const mockUpdatedStep = { id: 1, title: 'Updated Title' };
      mockStepsService.update.mockResolvedValue(mockUpdatedStep);

      const result = await controller.update(
        stepId,
        updateDto,
        mockTeacher,
        mockFile,
      );

      expect(mockStepsService.update).toHaveBeenCalledWith(
        stepId,
        updateDto,
        mockTeacher,
        mockFile,
      );
      expect(result).toEqual(mockUpdatedStep);
    });
  });

  describe('remove', () => {
    it('should delegate step removal to stepsService', async () => {
      const stepId = 1;
      const mockDeleted = { id: 1, title: 'Deleted Step' };
      mockStepsService.remove.mockResolvedValue(mockDeleted);

      const result = await controller.remove(stepId, mockTeacher);

      expect(mockStepsService.remove).toHaveBeenCalledWith(stepId, mockTeacher);
      expect(result).toEqual(mockDeleted);
    });
  });

  describe('getProgress', () => {
    it('should return progression info for the student', async () => {
      const assignmentId = 10;
      const mockProgress = {
        totalSteps: 2,
        currentStepIndex: 0,
        isComplete: false,
        progressPercent: 50,
        nextStepId: 2,
        steps: [],
      };
      mockStepsService.getStepProgress.mockResolvedValue(mockProgress);

      const result = await controller.getProgress(assignmentId, mockUser);

      expect(mockStepsService.getStepProgress).toHaveBeenCalledWith(
        mockUser,
        assignmentId,
      );
      expect(result).toEqual(mockProgress);
    });
  });
});
