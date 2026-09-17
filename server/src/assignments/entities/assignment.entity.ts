import { Collection, type Rel } from '@mikro-orm/core';
import {
  Entity,
  Enum,
  ManyToOne,
  OneToMany,
  PrimaryKey,
  Property,
} from '@mikro-orm/decorators/legacy';
import { Course } from '../../courses/entities/course.entity';
import { Step } from '../../steps/entities/step.entity';
import { StepProgressionModeEnum } from '../../steps/enums/stepProgressionMode.enum';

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

  @Enum(() => StepProgressionModeEnum)
  stepProgressionMode: StepProgressionModeEnum = StepProgressionModeEnum.FREE;

  @ManyToOne(() => Course)
  course!: Rel<Course>;

  @OneToMany(() => Step, (step) => step.assignment)
  steps = new Collection<Step>(this);
}
