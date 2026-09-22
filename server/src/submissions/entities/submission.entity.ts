import type { Rel } from '@mikro-orm/core';
import { Entity, ManyToOne, PrimaryKey, Property } from '@mikro-orm/decorators/legacy';
import { Solution } from './solution.entity';

@Entity()
export class Submission {
  @PrimaryKey()
  id!: number;

  @Property({ nullable: true, type: 'text' })
  content?: string;

  @Property({ nullable: true })
  grade?: number;

  @Property({ type: 'text' })
  feedback_html!: string;

  @Property({ onCreate: () => new Date() })
  createdAt?: Date = new Date();

  @Property({ onUpdate: () => new Date() })
  updatedAt?: Date = new Date();

  @ManyToOne(() => Solution)
  solution!: Rel<Solution>;
}
