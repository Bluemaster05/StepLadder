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
import { isOpen } from '../assignment-opening.rule';
import { BeforeOpenEnum } from '../enums/beforeOpen.enum';

@Entity()
export class Assignment {
  @PrimaryKey()
  id!: number;

  @Property({ length: 50 })
  title!: string;

  @Property({ nullable: true })
  due_date?: Date;

  /** When a published assignment opens to students. Null means as soon as it is published. */
  @Property({ type: 'datetime', nullable: true })
  open_date?: Date | null;

  /** What students see until the open date. */
  @Enum({
    items: () => BeforeOpenEnum,
    default: BeforeOpenEnum.HIDE_ASSIGNMENT,
  })
  beforeOpen: BeforeOpenEnum & Opt = BeforeOpenEnum.HIDE_ASSIGNMENT;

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

  /** Whether the open date has come, by the server's clock. Not stored. */
  @Property({ persist: false })
  get isOpen(): boolean & Opt {
    return isOpen(this);
  }

  /** Whether students can hand in work right now, by the server's clock. Not stored. */
  @Property({ persist: false })
  get acceptsSubmissions(): boolean & Opt {
    return isOpen(this) && closedReason(this) === null;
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

  /**
   * Whether TAs may confirm and dismiss similarity flags. They can always see and add them.
   * Hidden, since students get assignments too; staff read it from GET /similarity.
   */
  @Property({ default: false, hidden: true })
  allowTaSimilarityResolution: boolean & Opt = false;

  /**
   * When students were notified that it opened. Null until then; see
   * EventNotificationsService.announceAssignment.
   */
  @Property({ type: 'datetime', nullable: true, hidden: true })
  announcedAt?: Date | null;

  @Index()
  @ManyToOne(() => Course)
  course!: Rel<Course>;

  @OneToMany(() => Step, (step) => step.assignment)
  steps = new Collection<Step>(this);
}
