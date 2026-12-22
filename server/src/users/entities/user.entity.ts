import { Cascade, Collection, Opt, raw } from '@mikro-orm/core';
import {
  Check,
  Entity,
  Enum,
  OneToMany,
  PrimaryKey,
  Property,
} from '@mikro-orm/decorators/legacy';
import { CourseMembership } from '../../courses/entities/course-membership.entity';
import { Submission } from '../../submissions/entities/submission.entity';
import { ALLOWED_ROLE_SETS, Role } from '../enums/role.enum';
import { Solution } from '../../submissions/entities/solution.entity';
import { RefreshToken } from '../../auth/entities/refresh-token.entity';

/** "First Last" in SQL, for the user table under `alias`; the same as `User.fullName`. */
export const fullNameSql = (alias: string) =>
  `trim(${alias}."first_name" || ' ' || ${alias}."last_name")`;

/**
 * Users are listed by last name, then first name; email keeps the same names in a fixed order.
 * An account with no last name yet sorts by its first name, among the rest rather than ahead of
 * them. One object per key, since MikroORM won't mix raw and field keys in one, and new ones
 * each call, since a raw key is used up by the query it is in.
 */
export const byName = () => [
  {
    [raw(
      (alias) =>
        `coalesce(nullif(${alias}."last_name", ''), ${alias}."first_name")`,
    )]: 'asc' as const,
  },
  { firstName: 'asc' as const },
  { email: 'asc' as const },
];

const allowedRoleSetsSql = ALLOWED_ROLE_SETS.map(
  (set) => `array[${set.map((role) => `'${role}'`).join(', ')}]::text[]`,
).join(', ');

@Entity()
@Check({
  name: 'user_roles_allowed_check',
  expression: `"roles" in (${allowedRoleSetsSql})`,
})
export class User {
  @PrimaryKey()
  id!: number;

  @Property({ length: 255, unique: true })
  email!: string;

  @Property({ length: 100 })
  firstName!: string;

  // Empty for accounts made before names were stored, until someone fills it in
  @Property({ length: 100 })
  lastName!: string;

  @Property({ length: 255, hidden: true })
  hashedPassword!: string;

  /**
   * When the user proved they own `email`, by a link sent to it. Null until then, and again
   * after an admin changes it. Course invites are only claimed, and notification emails
   * only sent, once it is set.
   */
  @Property({ type: 'datetime', nullable: true })
  emailVerifiedAt?: Date | null = null;

  /** "First Last", or just the first name while there is no last name */
  get fullName(): string & Opt {
    return `${this.firstName} ${this.lastName}`.trim();
  }

  // Always one of ALLOWED_ROLE_SETS, in enum order
  @Enum({ items: () => Role, array: true })
  roles: Role[] & Opt = [Role.STUDENT];

  @Property({ onCreate: () => new Date() })
  createdAt: Date & Opt = new Date();

  @Property({ onUpdate: () => new Date() })
  updatedAt: Date & Opt = new Date();

  @OneToMany(() => CourseMembership, (membership) => membership.user)
  courseMemberships = new Collection<CourseMembership>(this);

  @OneToMany(() => Solution, (solution) => solution.user, {
    cascade: [Cascade.ALL],
    orphanRemoval: true,
  })
  solutions = new Collection<Solution>(this);

  @OneToMany(() => RefreshToken, (token) => token.user, {
    cascade: [Cascade.ALL],
    orphanRemoval: true,
  })
  refreshTokens = new Collection<RefreshToken>(this);
}
