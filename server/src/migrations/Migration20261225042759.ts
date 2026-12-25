import { Migration } from '@mikro-orm/migrations';

export class Migration20261225042759 extends Migration {

  override name = 'Migration20261225042759';

  override up(): void | Promise<void> {
    this.addSql(`alter table "mail_settings" add "provider" text not null default 'SMTP', add "graph_tenant_id" varchar(255) null, add "graph_client_id" varchar(255) null, add "graph_client_secret_encrypted" text null;`);
    this.addSql(`alter table "mail_settings" add constraint "mail_settings_provider_check" check ("provider" in ('SMTP', 'MICROSOFT_GRAPH'));`);

    this.addSql(`alter table "notification_sent" drop constraint "notification_sent_type_check";`);
    this.addSql(`alter table "notification_sent" add constraint "notification_sent_type_check" check ("type" in ('DUE_REMINDER', 'GRADE_POSTED', 'ASSIGNMENT_GRADED', 'GRADING_DIGEST', 'JOB_FAILED'));`);

    this.addSql(`alter table "notification_preference" drop constraint "notification_preference_type_check";`);
    this.addSql(`alter table "notification_preference" add constraint "notification_preference_type_check" check ("type" in ('DUE_REMINDER', 'GRADE_POSTED', 'ASSIGNMENT_GRADED', 'GRADING_DIGEST', 'JOB_FAILED'));`);
  }

  override down(): void | Promise<void> {
    this.addSql(`alter table "mail_settings" drop constraint "mail_settings_provider_check";`);
    this.addSql(`alter table "mail_settings" drop column "provider", drop column "graph_tenant_id", drop column "graph_client_id", drop column "graph_client_secret_encrypted";`);

    // Rows of the new type would break the old checks
    this.addSql(`delete from "notification_preference" where "type" = 'ASSIGNMENT_GRADED';`);
    this.addSql(`delete from "notification_sent" where "type" = 'ASSIGNMENT_GRADED';`);

    this.addSql(`alter table "notification_preference" drop constraint "notification_preference_type_check";`);
    this.addSql(`alter table "notification_preference" add constraint "notification_preference_type_check" check ("type" in ('DUE_REMINDER', 'GRADE_POSTED', 'GRADING_DIGEST', 'JOB_FAILED'));`);

    this.addSql(`alter table "notification_sent" drop constraint "notification_sent_type_check";`);
    this.addSql(`alter table "notification_sent" add constraint "notification_sent_type_check" check ("type" in ('DUE_REMINDER', 'GRADE_POSTED', 'GRADING_DIGEST', 'JOB_FAILED'));`);
  }

}
