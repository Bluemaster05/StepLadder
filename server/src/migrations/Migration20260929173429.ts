import { Migration } from '@mikro-orm/migrations';

export class Migration20260929173429 extends Migration {

  override name = 'Migration20260929173429';

  override up(): void | Promise<void> {
    this.addSql(`alter table "submission" add "status" text not null default 'AWAITING_REVIEW', add "grading_error" text null, add "grading_queued_at" timestamptz null, add "grading_started_at" timestamptz null, add "grading_finished_at" timestamptz null;`);
    this.addSql(`alter table "submission" add constraint "submission_status_check" check ("status" in ('QUEUED', 'RUNNING', 'AWAITING_REVIEW', 'GRADED', 'ERROR'));`);

    // Backfill. Before this, grade = null meant queued, running, stuck or awaiting review,
    // and a failed autograde was stored as a 0 with this placeholder feedback.
    const autogradeStep = `exists (
      select 1 from "solution" sol
      join "step" st on st."id" = sol."step_id"
      join "grading_type" gt on gt."id" = st."grading_type_id"
      where sol."id" = "submission"."solution_id" and gt."type" = 'AUTOGRADE'
    )`;
    this.addSql(`update "submission" set "grading_queued_at" = "created_at" where ${autogradeStep};`);
    this.addSql(`update "submission" set "status" = 'ERROR', "grade" = null, "feedback_html" = '', "grading_error" = 'Grading failed (recorded before status tracking)', "grading_finished_at" = "updated_at" where "grade" = 0 and "feedback_html" = 'Error during grading' and ${autogradeStep};`);
    this.addSql(`update "submission" set "status" = 'GRADED', "grading_finished_at" = "updated_at" where "grade" is not null;`);
    this.addSql(`update "submission" set "status" = 'ERROR', "grading_error" = 'Grading never finished (submitted before status tracking)', "grading_finished_at" = "updated_at" where "grade" is null and "status" <> 'ERROR' and ${autogradeStep};`);
  }

  override down(): void | Promise<void> {
    // Restore the old convention that a failed autograde is a 0 with placeholder feedback.
    this.addSql(`update "submission" set "grade" = 0, "feedback_html" = 'Error during grading' where "status" = 'ERROR';`);
    this.addSql(`alter table "submission" drop constraint "submission_status_check";`);
    this.addSql(`alter table "submission" drop column "status", drop column "grading_error", drop column "grading_queued_at", drop column "grading_started_at", drop column "grading_finished_at";`);
  }

}
