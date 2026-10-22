import { Migration } from '@mikro-orm/migrations';

export class Migration20261021204526 extends Migration {

  override name = 'Migration20261021204526';

  override up(): void | Promise<void> {
    // Each user keeps the one role they had
    this.addSql(`alter table "user" add "roles" text[] null;`);
    this.addSql(`update "user" set "roles" = array["role"];`);
    this.addSql(`alter table "user" alter column "roles" set not null;`);
    this.addSql(`alter table "user" drop constraint "user_role_check";`);
    this.addSql(`alter table "user" drop column "role";`);
    this.addSql(`alter table "user" add constraint "user_roles_allowed_check" check ("roles" in (array['STUDENT']::text[], array['TEACHER']::text[], array['PLATFORM_ADMIN']::text[], array['TEACHER', 'PLATFORM_ADMIN']::text[]));`);
    this.addSql(`alter table "user" add constraint "user_roles_check" check ("roles" <@ array['STUDENT'::text, 'TEACHER'::text, 'PLATFORM_ADMIN'::text]);`);

    this.addSql(`alter table "request_log" add "user_roles" text[] null;`);
    this.addSql(`update "request_log" set "user_roles" = array["user_role"] where "user_role" is not null;`);
    this.addSql(`alter table "request_log" drop constraint "request_log_user_role_check";`);
    this.addSql(`alter table "request_log" drop column "user_role";`);
    this.addSql(`alter table "request_log" add constraint "request_log_user_roles_check" check ("user_roles" <@ array['STUDENT'::text, 'TEACHER'::text, 'PLATFORM_ADMIN'::text]);`);
  }

  override down(): void | Promise<void> {
    this.addSql(`alter table "request_log" add "user_role" text null;`);
    this.addSql(`update "request_log" set "user_role" = "user_roles"[array_length("user_roles", 1)] where "user_roles" is not null;`);
    this.addSql(`alter table "request_log" drop constraint "request_log_user_roles_check";`);
    this.addSql(`alter table "request_log" drop column "user_roles";`);
    this.addSql(`alter table "request_log" add constraint "request_log_user_role_check" check ("user_role" in ('STUDENT', 'TEACHER', 'PLATFORM_ADMIN'));`);

    // A teacher who is also an admin goes back to being an admin only (the last role in enum order)
    this.addSql(`alter table "user" add "role" text not null default 'STUDENT';`);
    this.addSql(`update "user" set "role" = "roles"[array_length("roles", 1)];`);
    this.addSql(`alter table "user" drop constraint "user_roles_allowed_check";`);
    this.addSql(`alter table "user" drop constraint "user_roles_check";`);
    this.addSql(`alter table "user" drop column "roles";`);
    this.addSql(`alter table "user" add constraint "user_role_check" check ("role" in ('STUDENT', 'TEACHER', 'PLATFORM_ADMIN'));`);
  }

}
