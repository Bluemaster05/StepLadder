import { BigIntType, type Opt, type Rel } from '@mikro-orm/core';
import {
  Entity,
  Index,
  ManyToOne,
  PrimaryKey,
  Property,
} from '@mikro-orm/decorators/legacy';
import { Assignment } from './assignment.entity';
import { User } from '../../users/entities/user.entity';

/**
 * A file a teacher attached to an assignment (a handout, image, spec, starter zip).
 * The bytes live on disk under getAssignmentAttachmentsDir(); this row records the
 * name it is shown and downloaded under.
 */
@Entity()
export class AssignmentAttachment {
  @PrimaryKey()
  id!: number;

  @Index()
  @ManyToOne(() => Assignment, { deleteRule: 'cascade' })
  assignment!: Rel<Assignment>;

  /** The file's name as uploaded, shown to users and used for downloads. */
  @Property({ length: 255 })
  fileName!: string;

  /** The name the file is stored under inside the assignment's folder. */
  @Property({ length: 255 })
  storedName!: string;

  /** Set by the server from the file's extension, never taken from the client. */
  @Property({ length: 127 })
  mimeType!: string;

  @Property({ type: new BigIntType('number') })
  sizeBytes!: number;

  @ManyToOne(() => User, {
    nullable: true,
    deleteRule: 'set null',
    serializer: (user?: User | null) => user?.id ?? null,
  })
  uploadedBy?: Rel<User> | null;

  @Property({ onCreate: () => new Date() })
  createdAt: Date & Opt = new Date();
}
