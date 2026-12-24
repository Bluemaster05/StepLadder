import { Migration } from '@mikro-orm/migrations';

export class Migration20261224193323 extends Migration {

  override name = 'Migration20261224193323';

  override up(): void | Promise<void> {
    this.addSql(`create index "refresh_token_user_id_index" on "refresh_token" ("user_id");`);

    this.addSql(`drop index "submission_solution_id_index";`);
    this.addSql(`create index "submission_graded_by_id_index" on "submission" ("graded_by_id");`);
    this.addSql(`create index "submission_solution_latest_index" on "submission" ("solution_id", "created_at" desc, "id" desc) include ("grade", "status");`);

    // Existing runs get their submission's step before the column is required
    this.addSql(`alter table "grading_run" add "step_id" int null;`);
    this.addSql(`update "grading_run" r set "step_id" = sol."step_id" from "submission" s join "solution" sol on sol."id" = s."solution_id" where s."id" = r."submission_id";`);
    this.addSql(`alter table "grading_run" alter column "step_id" set not null;`);
    this.addSql(`alter table "grading_run" add constraint "grading_run_step_id_foreign" foreign key ("step_id") references "step" ("id") on delete cascade;`);
    this.addSql(`create index "grading_run_requested_by_id_index" on "grading_run" ("requested_by_id");`);
    this.addSql(`create index "grading_run_image_build_id_index" on "grading_run" ("image_build_id");`);
    this.addSql(`create index "grading_run_step_history_index" on "grading_run" ("step_id", "id" desc) include ("submission_id", "status", "trigger", "queued_at", "started_at", "finished_at");`);

    this.addSql(`create index "agent_tool_call_owner_id_index" on "agent_tool_call" ("owner_id");`);
  }

  override down(): void | Promise<void> {
    this.addSql(`alter table "grading_run" drop constraint "grading_run_step_id_foreign";`);

    this.addSql(`drop index "agent_tool_call_owner_id_index";`);

    this.addSql(`drop index "grading_run_requested_by_id_index";`);
    this.addSql(`drop index "grading_run_image_build_id_index";`);
    this.addSql(`drop index "grading_run_step_history_index";`);
    this.addSql(`alter table "grading_run" drop column "step_id";`);

    this.addSql(`drop index "refresh_token_user_id_index";`);

    this.addSql(`drop index "submission_graded_by_id_index";`);
    this.addSql(`drop index "submission_solution_latest_index";`);
    this.addSql(`create index "submission_solution_id_index" on "submission" ("solution_id");`);
  }

}
