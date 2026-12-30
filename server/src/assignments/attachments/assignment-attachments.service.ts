import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { EntityManager } from '@mikro-orm/postgresql';
import { randomUUID } from 'crypto';
import { promises as fs } from 'fs';
import path from 'path';
import { AssignmentsService } from '../assignments.service';
import { isOpen } from '../assignment-opening.rule';
import { assertCourseNotArchived } from '../../courses/archivedCourse';
import {
  AssignmentAttachment,
  AttachmentKindEnum,
} from '../entities/assignment-attachment.entity';
import { Assignment } from '../entities/assignment.entity';
import { Step } from '../../steps/entities/step.entity';
import { lockedStepIds } from '../../steps/lockedSteps';
import { User } from '../../users/entities/user.entity';
import { JwtPayload } from '../../common/types/JwtPayload.interface';
import { getAssignmentAttachmentsFolder } from '../../common/functions/storagePaths';
import { moveUploadedFile } from '../../common/uploads/moveUploadedFile';
import { stackOf } from '../../logging/stackOf';
import { ATTACHMENT_TYPES, attachmentExtension } from './attachment-file.pipe';
import { AssignmentAttachmentResponseDto } from './assignment-attachment-response.dto';
import { CreateAttachmentLinkDto } from './create-attachment-link.dto';

/** Keeps a name safe for a Content-Disposition header and a download dialog. */
export function cleanFileName(name: string): string {
  const base = path
    .basename(name)
    .replace(/[\r\n"\\/]/g, '_')
    .trim();
  return base.slice(-255) || 'attachment';
}

/** A link's title, or its address without the scheme when it has none. */
function linkTitle(dto: CreateAttachmentLinkDto): string {
  const title = dto.title?.replace(/[\r\n]+/g, ' ').trim();
  return (title || dto.url.replace(/^https?:\/\//i, '')).slice(0, 255);
}

export interface AttachmentFile {
  filePath: string;
  fileName: string;
  mimeType: string;
}

@Injectable()
export class AssignmentAttachmentsService {
  private readonly logger = new Logger(AssignmentAttachmentsService.name);

  constructor(
    private readonly em: EntityManager,
    private readonly assignmentsService: AssignmentsService,
  ) {}

  /**
   * Attachments of an assignment the user can open, oldest first: the assignment's own
   * and its steps' (each with its stepId). Students don't get those of draft steps, of steps
   * still locked for them, or of any step before the assignment opens.
   */
  async list(
    assignmentId: number,
    user: JwtPayload,
  ): Promise<AssignmentAttachmentResponseDto[]> {
    const assignment = await this.assignmentsService.findOne(
      assignmentId,
      user,
    );
    const isStaff = await this.assignmentsService.isCourseStaff(
      assignment,
      user,
    );
    const attachments = await this.em.find(
      AssignmentAttachment,
      {
        assignment: assignmentId,
        ...(!isStaff && {
          $or: [
            { step: null },
            ...(isOpen(assignment) ? [{ step: { isDraft: false } }] : []),
          ],
        }),
      },
      { orderBy: { createdAt: 'asc', id: 'asc' } },
    );
    const locked = isStaff
      ? new Set<number>()
      : await lockedStepIds(this.em, user.id, assignment);
    return attachments
      .filter((a) => !a.step || !locked.has(a.step.id))
      .map((a) => AssignmentAttachmentResponseDto.from(a));
  }

  /** Keeps an upload as an attachment. Only the course's teacher gets this far. */
  async add(
    assignmentId: number,
    file: Express.Multer.File,
    user: JwtPayload,
    stepId?: number,
  ): Promise<AssignmentAttachmentResponseDto> {
    const { assignment, step } = await this.target(assignmentId, user, stepId);
    const extension = attachmentExtension(file.originalname);
    const folder = getAssignmentAttachmentsFolder(assignment.id);
    const storedName = `${randomUUID()}${extension}`;

    await fs.mkdir(folder, { recursive: true });
    await moveUploadedFile(file, path.join(folder, storedName));

    const attachment = this.em.create(AssignmentAttachment, {
      assignment,
      step,
      kind: AttachmentKindEnum.FILE,
      fileName: cleanFileName(file.originalname),
      storedName,
      mimeType: ATTACHMENT_TYPES[extension] ?? 'application/octet-stream',
      sizeBytes: file.size,
      uploadedBy: this.em.getReference(User, user.id),
    });
    try {
      await this.em.flush();
    } catch (err) {
      await fs.rm(path.join(folder, storedName), { force: true });
      throw err;
    }
    return AssignmentAttachmentResponseDto.from(attachment);
  }

  /** Attaches a web link. Only the course's teacher gets this far. */
  async addLink(
    assignmentId: number,
    dto: CreateAttachmentLinkDto,
    user: JwtPayload,
    stepId?: number,
  ): Promise<AssignmentAttachmentResponseDto> {
    const { assignment, step } = await this.target(assignmentId, user, stepId);
    const attachment = this.em.create(AssignmentAttachment, {
      assignment,
      step,
      kind: AttachmentKindEnum.LINK,
      fileName: linkTitle(dto),
      url: dto.url,
      uploadedBy: this.em.getReference(User, user.id),
    });
    await this.em.flush();
    return AssignmentAttachmentResponseDto.from(attachment);
  }

  /** The file behind an attachment, for a user who can open the assignment. */
  async file(
    assignmentId: number,
    attachmentId: number,
    user: JwtPayload,
  ): Promise<AttachmentFile> {
    const attachment = await this.findAttachment(
      assignmentId,
      attachmentId,
      user,
    );
    if (!attachment.storedName) {
      throw new NotFoundException('This attachment is a link, not a file.');
    }
    const filePath = path.join(
      getAssignmentAttachmentsFolder(assignmentId),
      attachment.storedName,
    );
    try {
      await fs.access(filePath);
    } catch {
      throw new NotFoundException('This attachment file is missing.');
    }
    return {
      filePath,
      fileName: attachment.fileName,
      mimeType: attachment.mimeType ?? 'application/octet-stream',
    };
  }

  async remove(
    assignmentId: number,
    attachmentId: number,
    user: JwtPayload,
  ): Promise<void> {
    const { assignment, attachment } = await this.findAttachmentWithAssignment(
      assignmentId,
      attachmentId,
      user,
    );
    assertCourseNotArchived(assignment.course);
    const storedName = attachment.storedName;
    await this.em.remove(attachment).flush();
    if (!storedName) return;
    const filePath = path.join(
      getAssignmentAttachmentsFolder(assignmentId),
      storedName,
    );
    await fs.rm(filePath, { force: true }).catch((err: unknown) => {
      this.logger.warn(
        `Could not delete attachment file ${filePath}`,
        stackOf(err),
      );
    });
  }

  /** The assignment, and the step of it when one is given, to attach to. */
  private async target(
    assignmentId: number,
    user: JwtPayload,
    stepId?: number,
  ): Promise<{ assignment: Assignment; step: Step | null }> {
    const assignment = await this.assignmentsService.findOne(
      assignmentId,
      user,
    );
    assertCourseNotArchived(assignment.course);
    if (stepId === undefined) return { assignment, step: null };
    const step = await this.em.findOne(Step, {
      id: stepId,
      assignment: assignmentId,
    });
    if (!step) {
      throw new NotFoundException(
        `Step ${stepId} not found on assignment ${assignmentId}`,
      );
    }
    return { assignment, step };
  }

  private async findAttachment(
    assignmentId: number,
    attachmentId: number,
    user: JwtPayload,
  ): Promise<AssignmentAttachment> {
    const { attachment } = await this.findAttachmentWithAssignment(
      assignmentId,
      attachmentId,
      user,
    );
    return attachment;
  }

  private async findAttachmentWithAssignment(
    assignmentId: number,
    attachmentId: number,
    user: JwtPayload,
  ): Promise<{ assignment: Assignment; attachment: AssignmentAttachment }> {
    const assignment = await this.assignmentsService.findOne(
      assignmentId,
      user,
    );
    const attachment = await this.em.findOne(
      AssignmentAttachment,
      { id: attachmentId, assignment: assignmentId },
      { populate: ['step'] },
    );
    // Students can't reach the attachments of a draft step, or of one they can't open yet
    const isHidden =
      !!attachment?.step &&
      !(await this.assignmentsService.isCourseStaff(assignment, user)) &&
      (attachment.step.isDraft ||
        !isOpen(assignment) ||
        (await lockedStepIds(this.em, user.id, assignment)).has(
          attachment.step.id,
        ));
    if (!attachment || isHidden) {
      throw new NotFoundException(
        `Attachment ${attachmentId} not found on assignment ${assignmentId}`,
      );
    }
    return { assignment, attachment };
  }
}
