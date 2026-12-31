import { Migration } from '@mikro-orm/migrations';

export class Migration20261230154916 extends Migration {

  override name = 'Migration20261230154916';

  override up(): void | Promise<void> {
    this.addSql(`alter table "grader_config" add "share_submission" boolean not null default false, add "student_network" text not null default 'NONE', add "student_memory_mb" int not null default 512;`);
    this.addSql(`alter table "grader_config" add constraint "grader_config_student_network_check" check ("student_network" in ('NONE', 'GRADER'));`);

    this.addSql(`alter table "lab" add "grader_check" jsonb null;`);

    this.addSql(`alter table "lab_run" add "isolated" boolean not null default false, add "is_check" boolean not null default false;`);

    this.addSql(`alter table "sandbox_session" add "isolated" boolean not null default false;`);

    this.addSql(`alter table "step" add "grader_check" jsonb null;`);

    this.addSql(`alter table "grading_run" add "isolated" boolean not null default false;`);
  }

  override down(): void | Promise<void> {
    this.addSql(`alter table "grader_config" drop constraint "grader_config_student_network_check";`);
    this.addSql(`alter table "grader_config" drop column "share_submission", drop column "student_network", drop column "student_memory_mb";`);

    this.addSql(`alter table "grading_run" drop column "isolated";`);

    this.addSql(`alter table "lab" drop column "grader_check";`);

    this.addSql(`alter table "lab_run" drop column "isolated", drop column "is_check";`);

    this.addSql(`alter table "sandbox_session" drop column "isolated";`);

    this.addSql(`alter table "step" drop column "grader_check";`);
  }

}
