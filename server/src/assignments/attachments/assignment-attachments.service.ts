import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { EntityManager } from '@mikro-orm/postgresql';
import { randomUUID } from 'crypto';
import { promises as fs } from 'fs';
import path from 'path';
import { AssignmentsService } from '../assignments.service';
import { AssignmentAttachment } from '../entities/assignment-attachment.entity';
import { User } from '../../users/entities/user.entity';
import { JwtPayload } from '../../common/types/JwtPayload.interface';
import { getAssignmentAttachmentsFolder } from '../../common/functions/storagePaths';
import { moveUploadedFile } from '../../common/uploads/moveUploadedFile';
import { stackOf } from '../../logging/stackOf';
import { ATTACHMENT_TYPES, attachmentExtension } from './attachment-file.pipe';
import { AssignmentAttachmentResponseDto } from './assignment-attachment-response.dto';

/** Keeps a name safe for a Content-Disposition header and a download dialog. */
function cleanFileName(name: string): string {
  const base = path
    .basename(name)
    .replace(/[\r\n"\\/]/g, '_')
    .trim();
  return base.slice(-255) || 'attachment';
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

  /** Attachments of an assignment the user can open, oldest first. */
  async list(
    assignmentId: number,
    user: JwtPayload,
  ): Promise<AssignmentAttachmentResponseDto[]> {
    await this.assignmentsService.findOne(assignmentId, user);
    const attachments = await this.em.find(
      AssignmentAttachment,
      { assignment: assignmentId },
      { orderBy: { createdAt: 'asc', id: 'asc' } },
    );
    return attachments.map((a) => AssignmentAttachmentResponseDto.from(a));
  }

  /** Keeps an upload as an attachment. Only the course's teacher gets this far. */
  async add(
    assignmentId: number,
    file: Express.Multer.File,
    user: JwtPayload,
  ): Promise<AssignmentAttachmentResponseDto> {
    const assignment = await this.assignmentsService.findOne(
      assignmentId,
      user,
    );
    const extension = attachmentExtension(file.originalname);
    const folder = getAssignmentAttachmentsFolder(assignment.id);
    const storedName = `${randomUUID()}${extension}`;

    await fs.mkdir(folder, { recursive: true });
    await moveUploadedFile(file, path.join(folder, storedName));

    const attachment = this.em.create(AssignmentAttachment, {
      assignment,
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
      mimeType: attachment.mimeType,
    };
  }

  async remove(
    assignmentId: number,
    attachmentId: number,
    user: JwtPayload,
  ): Promise<void> {
    const attachment = await this.findAttachment(
      assignmentId,
      attachmentId,
      user,
    );
    const filePath = path.join(
      getAssignmentAttachmentsFolder(assignmentId),
      attachment.storedName,
    );
    await this.em.remove(attachment).flush();
    await fs.rm(filePath, { force: true }).catch((err: unknown) => {
      this.logger.warn(
        `Could not delete attachment file ${filePath}`,
        stackOf(err),
      );
    });
  }

  private async findAttachment(
    assignmentId: number,
    attachmentId: number,
    user: JwtPayload,
  ): Promise<AssignmentAttachment> {
    await this.assignmentsService.findOne(assignmentId, user);
    const attachment = await this.em.findOne(AssignmentAttachment, {
      id: attachmentId,
      assignment: assignmentId,
    });
    if (!attachment) {
      throw new NotFoundException(
        `Attachment ${attachmentId} not found on assignment ${assignmentId}`,
      );
    }
    return attachment;
  }
}
