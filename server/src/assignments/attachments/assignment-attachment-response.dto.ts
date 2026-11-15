import { ApiProperty } from '@nestjs/swagger';
import { AssignmentAttachment } from '../entities/assignment-attachment.entity';
import { isInlineType } from './attachment-file.pipe';

export class AssignmentAttachmentResponseDto {
  @ApiProperty({ example: 1 })
  id!: number;

  @ApiProperty({ example: 1 })
  assignmentId!: number;

  @ApiProperty({
    description: 'Name the file was uploaded under',
    example: 'spec.pdf',
  })
  fileName!: string;

  @ApiProperty({ example: 'application/pdf' })
  mimeType!: string;

  @ApiProperty({ description: 'Size in bytes', example: 204800 })
  sizeBytes!: number;

  @ApiProperty({
    description:
      'Whether a browser can show the file in place (images and PDFs)',
    example: true,
  })
  isInline!: boolean;

  @ApiProperty({ example: '2026-11-15T12:00:00.000Z' })
  createdAt!: Date;

  static from(
    attachment: AssignmentAttachment,
  ): AssignmentAttachmentResponseDto {
    return {
      id: attachment.id,
      assignmentId: attachment.assignment.id,
      fileName: attachment.fileName,
      mimeType: attachment.mimeType,
      sizeBytes: attachment.sizeBytes,
      isInline: isInlineType(attachment.mimeType),
      createdAt: attachment.createdAt,
    };
  }
}
