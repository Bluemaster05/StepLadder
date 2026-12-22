import { Opt, type Rel } from '@mikro-orm/core';
import {
  Entity,
  Enum,
  Index,
  ManyToOne,
  PrimaryKey,
  Property,
} from '@mikro-orm/decorators/legacy';
import { User } from '../../users/entities/user.entity';

export enum EmailTokenPurpose {
  /** Proves the user owns their email */
  VERIFY_EMAIL = 'VERIFY_EMAIL',
  /** Forgot password */
  RESET_PASSWORD = 'RESET_PASSWORD',
  /** An account an admin made: the person picks their first password */
  SET_PASSWORD = 'SET_PASSWORD',
  /** Moves the account to `newEmail` once that address confirms */
  CHANGE_EMAIL = 'CHANGE_EMAIL',
}

/**
 * A one-time link sent by email. Only a hash of the token is stored, like refresh tokens,
 * so someone reading the database can't use the links.
 */
@Entity()
@Index({ properties: ['user', 'purpose'] })
export class EmailToken {
  @PrimaryKey()
  id!: number;

  @ManyToOne(() => User, { deleteRule: 'cascade' })
  user!: Rel<User>;

  @Enum(() => EmailTokenPurpose)
  purpose!: EmailTokenPurpose;

  @Property({ length: 64, unique: true })
  tokenHash!: string;

  /** The address the account moves to, for CHANGE_EMAIL */
  @Property({ length: 255, nullable: true })
  newEmail?: string | null;

  @Property()
  expiresAt!: Date;

  /** Set when the link is used; a used link never works again */
  @Property({ type: 'datetime', nullable: true })
  usedAt?: Date | null;

  @Property({ onCreate: () => new Date() })
  createdAt: Date & Opt = new Date();
}
