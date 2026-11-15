import { Migration } from '@mikro-orm/migrations';

export class Migration20261115211522 extends Migration {
  override name = 'Migration20261115211522';

  override up(): void | Promise<void> {
    this.addSql(
      `create table "assignment_attachment" ("id" serial primary key, "assignment_id" int not null, "file_name" varchar(255) not null, "stored_name" varchar(255) not null, "mime_type" varchar(127) not null, "size_bytes" bigint not null, "uploaded_by_id" int null, "created_at" timestamptz not null);`,
    );
    this.addSql(
      `create index "assignment_attachment_assignment_id_index" on "assignment_attachment" ("assignment_id");`,
    );

    this.addSql(
      `alter table "assignment_attachment" add constraint "assignment_attachment_assignment_id_foreign" foreign key ("assignment_id") references "assignment" ("id") on delete cascade;`,
    );
    this.addSql(
      `alter table "assignment_attachment" add constraint "assignment_attachment_uploaded_by_id_foreign" foreign key ("uploaded_by_id") references "user" ("id") on delete set null;`,
    );
  }

  override down(): void | Promise<void> {
    this.addSql(`drop table if exists "assignment_attachment" cascade;`);
  }
}
