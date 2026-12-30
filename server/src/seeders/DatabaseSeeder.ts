import { EntityManager } from '@mikro-orm/postgresql';
import { Seeder } from '@mikro-orm/seeder';
import { Role } from '../users/enums/role.enum';
import { seedWebServices } from './scenarios/webServices';
import { seedChen, seedOkafor, seedRivera } from './scenarios/otherTeachers';
import { seedAnalyticsLab } from './scenarios/analyticsLab';
import { seedFiller } from './scenarios/filler';
import { seedBase } from './scenarios/base';
import { exportSeedZips, loadRecordedResults } from './support/fixtures';
import { includes, seedProfileFromEnv } from './support/profile';
import { SeedBuilder } from './support/SeedBuilder';

/**
 * Seeds the database. SEED_PROFILE picks how much (base | small | medium | large,
 * default medium); docs/SeedData.md lists the accounts and what each one shows.
 *
 *   SEED_PROFILE=small yarn db:seed:fresh
 *   SEED_PROFILE=base yarn db:seed   (reference data only, keeps existing rows)
 */
export class DatabaseSeeder extends Seeder {
  async run(em: EntityManager) {
    const profile = seedProfileFromEnv();
    console.log(`Seeding with the "${profile}" profile...`);

    if (profile === 'base') {
      await seedBase(em);
      console.log(
        'Seeded submission types, grading types and grader defaults.',
      );
      return;
    }

    const b = new SeedBuilder(em, await loadRecordedResults());
    await b.init();
    b.user('platformadmin@example.com', Role.PLATFORM_ADMIN);
    b.user('studentviewer@example.com', Role.STUDENT, Role.PLATFORM_VIEWER);
    b.user('teacherviewer@example.com', Role.TEACHER, Role.PLATFORM_VIEWER);

    const courses = await seedWebServices(b, profile);
    if (includes(profile, 'medium')) {
      courses.push(...(await seedRivera(b)));
      courses.push(...(await seedChen(b)));
      courses.push(...(await seedOkafor(b)));
      await seedAnalyticsLab(b);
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
