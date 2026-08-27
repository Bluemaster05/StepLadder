import { Entity, ManyToOne, PrimaryKey, Property } from "@mikro-orm/core";
import { Assignment } from "../../assignments/entities/assignment.entity";
import { Step } from "../../steps/entities/step.entity";
import { User } from "../../users/entities/user.entity";
import { Solution } from "./solution.entity";

@Entity()
export class Submission {
    @PrimaryKey()
    id!: number;

    @Property({ nullable: true })
    content?: string;

    @Property({nullable: true})
    grade?: number;

    @Property({ type: 'text' })
    feedback_html!: string;

    @Property({ onCreate: () => new Date() })
    createdAt?: Date = new Date();

    @Property({ onUpdate: () => new Date() })
    updatedAt?: Date = new Date();

    @ManyToOne(() => Solution)
    solution!: Solution;
}
