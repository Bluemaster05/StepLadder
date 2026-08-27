import { Collection, Entity, Enum, OneToMany, PrimaryKey } from "@mikro-orm/core";
import { SubmissionTypeEnum } from "../enums/SubmissionType.enum";
import { Step } from "../../steps/entities/step.entity";

@Entity()
export class SubmissionType {
    @PrimaryKey()
    id!: number;
    
    @Enum(() => SubmissionTypeEnum)
    type!: SubmissionTypeEnum;

    @OneToMany(() => Step, step => step.submissionType)
    steps = new Collection<Step>(this);
}
