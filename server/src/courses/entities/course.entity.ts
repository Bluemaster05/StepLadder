import { Collection, Entity, Enum, OneToMany, PrimaryKey, Property } from "@mikro-orm/core";
import { Assignment } from "../../assignments/entities/assignment.entity";
import { CourseMembership } from "./course-membership.entity";
import { Semester } from "../enums/semester.enum";

@Entity()
export class Course {
    @PrimaryKey()
    id!: number;

    @Property({ length: 50 })
    title!: string;

    @Property({ unsigned: true, nullable: true })
    sequence_number?: number;

    @Enum({nullable: true, items: () => Semester})
    semester?: Semester;

    @Property({ unsigned: true, nullable: true })
    year?: number;

    @Property({ onCreate: () => new Date() })
    createdAt?: Date = new Date();

    @Property({ onUpdate: () => new Date() })
    updatedAt?: Date = new Date();

    @OneToMany(() => Assignment, assignment => assignment.course)
    assignments = new Collection<Assignment>(this);

    @OneToMany(() => CourseMembership, membership => membership.course)
    memberships = new Collection<CourseMembership>(this);
}
