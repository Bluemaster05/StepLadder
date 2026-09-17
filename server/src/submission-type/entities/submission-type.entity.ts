import { Collection } from '@mikro-orm/core';
import {
  Entity,
  Enum,
  OneToMany,
  PrimaryKey,
} from '@mikro-orm/decorators/legacy';
import { SubmissionTypeEnum } from '../enums/SubmissionType.enum';
import { Step } from '../../steps/entities/step.entity';

@Entity()
export class SubmissionType {
  @PrimaryKey()
  id!: number;

  @Enum(() => SubmissionTypeEnum)
  type!: SubmissionTypeEnum;

  @OneToMany(() => Step, (step) => step.submissionType)
  steps = new Collection<Step>(this);
}
