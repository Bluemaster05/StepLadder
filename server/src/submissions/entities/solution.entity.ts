import { Cascade, Collection, type Rel } from '@mikro-orm/core';
import {
  Entity,
  Index,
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

  /**
   * When a step with nothing to hand in was marked done. Other steps are finished by an
   * attempt, which has its own time.
   */
  @Property({ type: 'datetime', nullable: true, hidden: true })
  completedAt?: Date | null;

  /**
   * A grade the teacher set for the step in place of the one the attempts earned. The
   * attempts keep their own grades, so clearing this brings the earned grade back.
   */
  @Property({ type: 'integer', nullable: true })
  gradeOverride?: number | null;

  @Index()
  // Hidden: solutions go out with submissions, and this could be the teacher's whole account
  @ManyToOne(() => User, {
    nullable: true,
    deleteRule: 'set null',
    hidden: true,
  })
  gradeOverriddenBy?: Rel<User> | null;

  @Property({ type: 'datetime', nullable: true })
  gradeOverriddenAt?: Date | null;

  /**
   * Additional attempts granted to this student on top of the step's max_attempts.
   * Null means the student uses the step's default limit.
   */
  @Property({ type: 'integer', nullable: true })
  extraAttempts?: number | null;

  @Index()
  // Hidden: solutions go out with submissions, and this could be the teacher's whole account
  @ManyToOne(() => User, {
    nullable: true,
    deleteRule: 'set null',
    hidden: true,
  })
  extraAttemptsBy?: Rel<User> | null;

  @Property({ type: 'datetime', nullable: true })
  extraAttemptsAt?: Date | null;

  /** When staff last let the student off the step's resubmission cooldown. */
  @Property({ type: 'datetime', nullable: true, hidden: true })
  cooldownResetAt?: Date | null;

  @OneToMany(() => Submission, (submission) => submission.solution, {
    cascade: [Cascade.ALL],
    orphanRemoval: true,
  })
  submissions = new Collection<Submission>(this);

  @ManyToOne(() => User)
  user!: Rel<User>;

  @Index()
  @ManyToOne(() => Step)
  step!: Rel<Step>;
}
