import { Migration } from '@mikro-orm/migrations';

export class Migration20261230150143 extends Migration {

  override name = 'Migration20261230150143';

  override up(): void | Promise<void> {
    this.addSql(`alter table "user" drop constraint "user_roles_allowed_check";`);
    this.addSql(`alter table "user" drop constraint "user_roles_check";`);
    this.addSql(`alter table "user" add constraint "user_roles_allowed_check" check ("roles" in (array['STUDENT']::text[], array['TEACHER']::text[], array['PLATFORM_ADMIN']::text[], array['TEACHER', 'PLATFORM_ADMIN']::text[], array['STUDENT', 'PLATFORM_VIEWER']::text[], array['TEACHER', 'PLATFORM_VIEWER']::text[]));`);
    this.addSql(`alter table "user" add constraint "user_roles_check" check ("roles" <@ array['STUDENT'::text, 'TEACHER'::text, 'PLATFORM_VIEWER'::text, 'PLATFORM_ADMIN'::text]);`);

    this.addSql(`alter table "request_log" drop constraint "request_log_user_roles_check";`);
    this.addSql(`alter table "request_log" add constraint "request_log_user_roles_check" check ("user_roles" <@ array['STUDENT'::text, 'TEACHER'::text, 'PLATFORM_VIEWER'::text, 'PLATFORM_ADMIN'::text]);`);
  }

  override down(): void | Promise<void> {
    // Viewers go back to being only the student or teacher they were
    this.addSql(`alter table "request_log" drop constraint "request_log_user_roles_check";`);
    this.addSql(`update "request_log" set "user_roles" = array_remove("user_roles", 'PLATFORM_VIEWER') where 'PLATFORM_VIEWER' = any("user_roles");`);
    this.addSql(`alter table "request_log" add constraint "request_log_user_roles_check" check (user_roles <@ ARRAY['STUDENT'::text, 'TEACHER'::text, 'PLATFORM_ADMIN'::text]);`);

    this.addSql(`alter table "user" drop constraint "user_roles_allowed_check";`);
    this.addSql(`alter table "user" drop constraint "user_roles_check";`);
    this.addSql(`update "user" set "roles" = array_remove("roles", 'PLATFORM_VIEWER') where 'PLATFORM_VIEWER' = any("roles");`);
    this.addSql(`alter table "user" add constraint "user_roles_allowed_check" check ((((roles = ARRAY['STUDENT'::text]) OR (roles = ARRAY['TEACHER'::text])) OR (roles = ARRAY['PLATFORM_ADMIN'::text])) OR (roles = ARRAY['TEACHER'::text, 'PLATFORM_ADMIN'::text]));`);
    this.addSql(`alter table "user" add constraint "user_roles_check" check (roles <@ ARRAY['STUDENT'::text, 'TEACHER'::text, 'PLATFORM_ADMIN'::text]);`);
  }

}
