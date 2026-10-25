import { Cascade, Collection, Opt } from '@mikro-orm/core';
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

/** Users are listed by last name, then first name; email keeps the same names in a fixed order. */
export const BY_NAME = {
  lastName: 'asc',
  firstName: 'asc',
  email: 'asc',
} as const;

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
