import { Cascade, Collection, Opt, type Rel } from '@mikro-orm/core';
import {
  Entity,
  ManyToOne,
  OneToMany,
  PrimaryKey,
  Property,
  Unique,
} from '@mikro-orm/decorators/legacy';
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
  user!: Rel<User>;

  @ManyToOne(() => Step)
  step!: Rel<Step>;
}
