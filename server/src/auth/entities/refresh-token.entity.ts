import { Opt, type Rel } from '@mikro-orm/core';
import {
  Entity,
  Index,
  ManyToOne,
  PrimaryKey,
  Property,
} from '@mikro-orm/decorators/legacy';
import { User } from '../../users/entities/user.entity';

@Entity()
export class RefreshToken {
  @PrimaryKey()
  id!: number;

  @Index()
  @ManyToOne(() => User, { deleteRule: 'cascade' })
  user!: Rel<User>;

  @Index()
  @Property({ length: 64 })
  tokenHash!: string;

  @Property()
  expiresAt!: Date;

  @Property()
  isRevoked: boolean & Opt = false;

  @Property({ nullable: true, length: 64 })
  replacedByTokenHash?: string;

  @Property({ onCreate: () => new Date() })
  createdAt: Date & Opt = new Date();
}
