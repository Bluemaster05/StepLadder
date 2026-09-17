import { Collection } from '@mikro-orm/core';
import {
  Entity,
  Enum,
  OneToMany,
  PrimaryKey,
} from '@mikro-orm/decorators/legacy';
import { GradingTypeEnum } from '../enums/gradingType.enum';
import { Step } from '../../steps/entities/step.entity';

@Entity()
export class GradingType {
  @PrimaryKey()
  id!: number;

  @Enum(() => GradingTypeEnum)
  type!: GradingTypeEnum;

  @OneToMany(() => Step, (step) => step.gradingType)
  steps = new Collection<Step>(this);
}
