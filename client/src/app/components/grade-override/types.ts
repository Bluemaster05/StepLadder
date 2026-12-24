import type { GradeOverrideDto } from '@/lib/api/grade-overrides.api';

export type GradeOverride = GradeOverrideDto;

/** Saves a grade, or with null removes the override. Resolves to what went wrong, or null. */
export type SaveGradeOverride = (grade: number | null) => Promise<string | null>;
