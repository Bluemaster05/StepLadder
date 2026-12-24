import { Migration } from '@mikro-orm/migrations';

export class Migration20261224042039 extends Migration {

  override name = 'Migration20261224042039';

  override up(): void | Promise<void> {
    this.addSql(`create index "course_teacher_id_index" on "course" ("teacher_id");`);

    this.addSql(`create index "course_membership_user_id_index" on "course_membership" ("user_id");`);

    this.addSql(`create index "assignment_course_id_index" on "assignment" ("course_id");`);

    this.addSql(`create index "step_assignment_id_index" on "step" ("assignment_id");`);

    this.addSql(`create index "solution_step_id_index" on "solution" ("step_id");`);

    this.addSql(`create index "submission_solution_id_index" on "submission" ("solution_id");`);
  }

  override down(): void | Promise<void> {
    this.addSql(`drop index "assignment_course_id_index";`);

    this.addSql(`drop index "course_teacher_id_index";`);

    this.addSql(`drop index "course_membership_user_id_index";`);

    this.addSql(`drop index "solution_step_id_index";`);

    this.addSql(`drop index "step_assignment_id_index";`);

    this.addSql(`drop index "submission_solution_id_index";`);
  }

}
