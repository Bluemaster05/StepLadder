import { type Opt, OptionalProps, type Rel } from '@mikro-orm/core';
import {
  Entity,
  Enum,
  Index,
  ManyToOne,
  PrimaryKey,
  Property,
} from '@mikro-orm/decorators/legacy';
import { Lab } from './lab.entity';
import { LabSampleKindEnum } from '../enums/labSampleKind.enum';

/** A sample submission in a lab: a zip, a single file or a text answer. */
@Entity()
@Index({ properties: ['lab'] })
export class LabSample {
  [OptionalProps]?:
    'createdAt' | 'textContent' | 'fileName' | 'originalName' | 'expectedScore';

  @PrimaryKey()
  id!: number;

  @ManyToOne(() => Lab, { deleteRule: 'cascade' })
  lab!: Rel<Lab>;

  @Property({ length: 80 })
  name!: string;

  @Enum(() => LabSampleKindEnum)
  kind!: LabSampleKindEnum;

  @Property({ type: 'text', nullable: true })
  textContent?: string | null;

  /** Server-generated name in the lab's samples folder. */
  @Property({ type: 'text', nullable: true })
  fileName?: string | null;

  /** The name the teacher uploaded it as; a File sample keeps it in the student folder. */
  @Property({ type: 'text', nullable: true })
  originalName?: string | null;

  /** The score the teacher expects, shown beside the result. Optional. */
  @Property({ type: 'double', nullable: true })
  expectedScore?: number | null;

  @Property({ type: 'integer', default: 0 })
  sortOrder: number & Opt = 0;

  @Property({ onCreate: () => new Date() })
  createdAt: Date = new Date();
}
