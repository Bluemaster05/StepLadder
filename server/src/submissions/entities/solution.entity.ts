import {
  Cascade,
  Collection,
  Entity,
  ManyToOne,
  OneToMany,
  Opt,
  PrimaryKey,
  Property,
  Unique,
} from '@mikro-orm/core';
import { Step } from '../../steps/entities/step.entity';
import { User } from '../../users/entities/user.entity';
import { Submission } from './submission.entity';

@Entity()
@Unique({ properties: ['user', 'step'] })
export class Solution {
  @PrimaryKey()
  id!: number;

  @Property({ default: 0 })
  attempts!: number;

  @Property({ default: false })
  isComplete: boolean = false;

  @OneToMany(() => Submission, (submission) => submission.solution, {
    cascade: [Cascade.ALL],
    orphanRemoval: true,
  })
  submissions = new Collection<Submission>(this);

  @ManyToOne(() => User)
  user!: User;

  @ManyToOne(() => Step)
  step!: Step;
}
