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

  @Index()
  @ManyToOne(() => Course)
  course!: Rel<Course>;

  @OneToMany(() => Step, (step) => step.assignment)
  steps = new Collection<Step>(this);
}
