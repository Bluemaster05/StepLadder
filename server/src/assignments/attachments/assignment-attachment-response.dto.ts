import { ApiProperty } from '@nestjs/swagger';
import {
  AssignmentAttachment,
  AttachmentKindEnum,
} from '../entities/assignment-attachment.entity';
import { isInlineType } from './attachment-file.pipe';

export class AssignmentAttachmentResponseDto {
  @ApiProperty({ example: 1 })
  id!: number;

  @ApiProperty({ example: 1 })
  assignmentId!: number;

  @ApiProperty({
    description: 'The step it belongs to, or null for the whole assignment',
    type: Number,
    nullable: true,
    example: null,
  })
  stepId!: number | null;

  @ApiProperty({ enum: AttachmentKindEnum, example: AttachmentKindEnum.FILE })
  kind!: AttachmentKindEnum;

  @ApiProperty({
    description: "Name the file was uploaded under, or a link's title",
    example: 'spec.pdf',
  })
  fileName!: string;

  @ApiProperty({
    description: 'Links only: the web address',
    type: String,
    nullable: true,
    example: null,
  })
  url!: string | null;

  @ApiProperty({
    description: 'Files only',
    type: String,
    nullable: true,
    example: 'application/pdf',
  })
  mimeType!: string | null;

  @ApiProperty({
    description: 'Files only: size in bytes',
    type: Number,
    nullable: true,
    example: 204800,
  })
  sizeBytes!: number | null;

  @ApiProperty({
    description:
      'Whether a browser can show the file in place (images and PDFs). False for links.',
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
      stepId: attachment.step?.id ?? null,
      kind: attachment.kind,
      fileName: attachment.fileName,
      url: attachment.url ?? null,
      mimeType: attachment.mimeType ?? null,
      sizeBytes: attachment.sizeBytes ?? null,
      isInline: attachment.mimeType ? isInlineType(attachment.mimeType) : false,
      createdAt: attachment.createdAt,
    };
  }
}
