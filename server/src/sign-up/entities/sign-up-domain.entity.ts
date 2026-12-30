import { Opt } from '@mikro-orm/core';
import { Entity, PrimaryKey, Property } from '@mikro-orm/decorators/legacy';

/** An email domain people may sign up with, set by platform admins on the Sign-up page. */
@Entity()
export class SignUpDomain {
  @PrimaryKey()
  id!: number;

  /** Lowercase, without the "@". Subdomains are listed on their own */
  @Property({ length: 255, unique: true })
  domain!: string;

  @Property({ onCreate: () => new Date() })
  createdAt: Date & Opt = new Date();
}
