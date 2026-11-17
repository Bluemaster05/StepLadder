import { BigIntType, type Opt, type Rel } from '@mikro-orm/core';
import {
  Entity,
  Enum,
  Index,
  ManyToOne,
  PrimaryKey,
  Property,
} from '@mikro-orm/decorators/legacy';
import { Assignment } from './assignment.entity';
import { User } from '../../users/entities/user.entity';
import { Step } from '../../steps/entities/step.entity';

export enum AttachmentKindEnum {
  /** An uploaded file kept on disk. */
  FILE = 'FILE',
  /** A web address. */
  LINK = 'LINK',
}

/**
 * A file or link a teacher attached to an assignment (a handout, image, spec, starter
 * zip, reference page), or to one of its steps. A file's bytes live on disk under
 * getAssignmentAttachmentsDir(); this row records the name it is shown and downloaded under.
 */
@Entity()
export class AssignmentAttachment {
  @PrimaryKey()
  id!: number;

  @Index()
  @ManyToOne(() => Assignment, { deleteRule: 'cascade' })
  assignment!: Rel<Assignment>;

  /** Set when the attachment belongs to one step rather than the whole assignment. */
  @Index()
  @ManyToOne(() => Step, { nullable: true, deleteRule: 'cascade' })
  step?: Rel<Step> | null;

  @Enum({ items: () => AttachmentKindEnum, default: AttachmentKindEnum.FILE })
  kind: AttachmentKindEnum & Opt = AttachmentKindEnum.FILE;

  /** A file's name as uploaded (shown and used for downloads), or a link's title. */
  @Property({ length: 255 })
  fileName!: string;

  /** Links only: the http(s) address. */
  @Property({ type: 'text', nullable: true })
  url?: string | null;

  /** Files only: the name the file is stored under inside the assignment's folder. */
  @Property({ length: 255, nullable: true })
  storedName?: string | null;

  /** Files only. Set by the server from the file's extension, never taken from the client. */
  @Property({ length: 127, nullable: true })
  mimeType?: string | null;

  /** Files only. */
  @Property({ type: new BigIntType('number'), nullable: true })
  sizeBytes?: number | null;

  @ManyToOne(() => User, {
    nullable: true,
    deleteRule: 'set null',
    serializer: (user?: User | null) => user?.id ?? null,
  })
  uploadedBy?: Rel<User> | null;

  @Property({ onCreate: () => new Date() })
  createdAt: Date & Opt = new Date();
}
