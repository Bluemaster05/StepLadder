/**
 * How much data the seed creates, from the SEED_PROFILE env variable:
 * - base:   only the reference data the app needs to work (submission and grading
 *           types, the default grader config, platform limits); no users or courses.
 *           Keeps existing rows, so it is safe on a real database.
 * - small:  one teacher's course covering every grading case (quick to seed and reset)
 * - medium: several teachers, courses and personas (the default; see docs/SeedData.md)
 * - large:  medium plus generated students, past courses and submissions, for lists
 *           and performance
 */
export const SEED_PROFILES = ['base', 'small', 'medium', 'large'] as const;
export type SeedProfile = (typeof SEED_PROFILES)[number];

function isSeedProfile(value: string): value is SeedProfile {
  return (SEED_PROFILES as readonly string[]).includes(value);
}

export function seedProfileFromEnv(
  value = process.env.SEED_PROFILE,
): SeedProfile {
  const profile = (value || 'medium').trim().toLowerCase();
  if (!isSeedProfile(profile)) {
    throw new Error(
      `Unknown SEED_PROFILE "${value}". Use one of: ${SEED_PROFILES.join(', ')}.`,
    );
  }
  return profile;
}

/** Whether `profile` includes everything in `minimum` (base < small < medium < large). */
export function includes(profile: SeedProfile, minimum: SeedProfile): boolean {
  return SEED_PROFILES.indexOf(profile) >= SEED_PROFILES.indexOf(minimum);
}
