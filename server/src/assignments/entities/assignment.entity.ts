import { Collection, Entity, ManyToOne, OneToMany, PrimaryKey, Property } from "@mikro-orm/core";
import { Course } from "../../courses/entities/course.entity";
import { Step } from "../../steps/entities/step.entity";

@Entity()
export class Assignment {
    @PrimaryKey()
    id!: number;

    @Property({ length: 50 })
    title!: string;

    @Property({ nullable: true })
    due_date?: Date;

    @Property({ onCreate: () => new Date() })
    createdAt?: Date = new Date();

    @Property({ onUpdate: () => new Date() })
    updatedAt?: Date = new Date();

    @Property()
    visableToStudents: boolean = false;

    @ManyToOne(() => Course)
    course!: Course;

    @OneToMany(() => Step, step => step.assignment)
    steps = new Collection<Step>(this);
}
