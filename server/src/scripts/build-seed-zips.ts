/**
 * Writes the seed graders and student uploads to storage/seed-zips/ for uploading by hand,
 * without re-seeding. Does not touch the database.
 */
import 'dotenv/config';
import { exportSeedZips } from '../seeders/support/fixtures';

exportSeedZips()
  .then((dir) => console.log(`Wrote seed zips to ${dir}`))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
