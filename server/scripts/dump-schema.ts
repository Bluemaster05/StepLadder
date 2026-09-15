import { MikroORM } from '@mikro-orm/postgresql';
import config from '../src/mikro-orm.config';
import * as fs from 'fs';
import * as path from 'path';

async function main() {
  const orm = await MikroORM.init({
    ...config,
    connect: false,
  });

  const sql = await orm.schema.getCreateSchemaSQL();

  const outputPath = path.resolve(__dirname, '../../docs/sql/create.sql');
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, sql.trim() + '\n', 'utf8');

  console.log(`Schema dump successfully written to ${outputPath}`);

  await orm.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
