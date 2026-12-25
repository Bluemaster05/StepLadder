import { Collection, type Opt, type Rel } from '@mikro-orm/core';
import {
  Entity,
  Enum,
  Index,
  ManyToOne,
  OneToMany,
  PrimaryKey,
  Property,
} from '@mikro-orm/decorators/legacy';
import { Course } from '../../courses/entities/course.entity';
import { Step } from '../../steps/entities/step.entity';
import { StepProgressionModeEnum } from '../../steps/enums/stepProgressionMode.enum';
import { ContentFormatEnum } from '../../common/content/contentFormat';
import { closedReason } from '../assignment-closing.rule';

@Entity()
export class Assignment {
  @PrimaryKey()
  id!: number;

  @Property({ length: 50 })
  title!: string;

  @Property({ nullable: true })
  due_date?: Date;

  @Property({ onCreate: () => new Date() })
  createdAt?: Date = new Date();

  @Property({ onUpdate: () => new Date() })
  updatedAt?: Date = new Date();

  @Property()
  visableToStudents: boolean = false;

  /** Closed by the teacher: students can read it but not hand anything in. */
  @Property({ default: false })
  isClosed: boolean & Opt = false;

  /** Whether students may still hand in work after the due date. */
  @Property({ default: false })
  allowLateSubmissions: boolean & Opt = false;

  /** The signed-in student's own due date, when they have one; see loadOwnDueDates. */
  @Property({ persist: false, hidden: true })
  ownDueDate?: Date;

  /** Whether students can hand in work right now, by the server's clock. Not stored. */
  @Property({ persist: false })
  get acceptsSubmissions(): boolean & Opt {
    return closedReason(this) === null;
  }

  /** Overview shown above the steps, in `instructionsFormat`. */
  @Property({ type: 'text', nullable: true })
  instructions?: string | null;

  @Enum({
    items: () => ContentFormatEnum,
    default: ContentFormatEnum.RICH_TEXT,
  })
  instructionsFormat: ContentFormatEnum & Opt = ContentFormatEnum.RICH_TEXT;

  @Enum(() => StepProgressionModeEnum)
  stepProgressionMode: StepProgressionModeEnum = StepProgressionModeEnum.FREE;

  @Index()
  @ManyToOne(() => Course)
  course!: Rel<Course>;

  @OneToMany(() => Step, (step) => step.assignment)
  steps = new Collection<Step>(this);
}
