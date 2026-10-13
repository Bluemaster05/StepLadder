import { EntityManager } from '@mikro-orm/postgresql';
import { Seeder } from '@mikro-orm/seeder';
import { Role } from '../users/enums/role.enum';
import { seedWebServices } from './scenarios/webServices';
import { seedChen, seedOkafor, seedRivera } from './scenarios/otherTeachers';
import { seedFiller } from './scenarios/filler';
import { exportSeedZips, loadRecordedResults } from './support/fixtures';
import { includes, seedProfileFromEnv } from './support/profile';
import { SeedBuilder } from './support/SeedBuilder';

/**
 * Seeds the dev database. SEED_PROFILE picks how much (small | medium | large, default
 * medium); docs/SeedData.md lists the accounts and what each one shows.
 *
 *   SEED_PROFILE=small yarn db:seed:fresh
 */
export class DatabaseSeeder extends Seeder {
  async run(em: EntityManager) {
    const profile = seedProfileFromEnv();
    console.log(`Seeding with the "${profile}" profile...`);

    const b = new SeedBuilder(em, await loadRecordedResults());
    await b.init();
    b.user('platformadmin@example.com', Role.PLATFORM_ADMIN);

    const courses = await seedWebServices(b, profile);
    if (includes(profile, 'medium')) {
      courses.push(...(await seedRivera(b)));
      courses.push(...(await seedChen(b)));
      courses.push(...(await seedOkafor(b)));
    }
    if (includes(profile, 'large')) {
      await seedFiller(
        b,
        courses.filter((c) => c.year === 2026),
      );
    }

    await b.flush();
    const zips = await exportSeedZips();
    const { users, solutions, files } = b.summary();
    console.log(
      `Seeded ${users} users and ${solutions} student solutions (${files} files in storage). Zips for manual uploads: ${zips}`,
    );
  }
}
