import { EntityManager } from "@mikro-orm/postgresql";
import { Seeder } from "@mikro-orm/seeder";
import { UserSeeder } from "./UserSeeder";
import { CourseSeeder } from "./CourseSeeder";
import { AssignmentSeeder } from "./AssignmentSeeder";
import { SubmissionTypeSeeder } from "./SubmissionTypeSeeder";
import { GradingTypeSeeder } from "./GradingTypeSeeder";
import { StepSeeder } from "./StepSeeder";

export class DatabaseSeeder extends Seeder {
    async run(em: EntityManager) {
        await this.call(em, [
            UserSeeder,
            CourseSeeder,
            AssignmentSeeder,
            SubmissionTypeSeeder,
            GradingTypeSeeder,
            StepSeeder
        ])
    }
}