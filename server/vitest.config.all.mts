import { defineConfig } from 'vitest/config';

// Runs the unit and e2e suites together so coverage is reported for the whole server
export default defineConfig({
  test: {
    projects: [
      { extends: './vitest.config.mts', test: { name: 'unit' } },
      { extends: './vitest.config.e2e.mts', test: { name: 'e2e' } },
    ],
    // The e2e tests share one database, so test files run one at a time
    fileParallelism: false,
    coverage: {
      provider: 'v8',
      reporter: ['text', 'text-summary', 'lcov', 'html'],
      reportsDirectory: './coverage/all',
      // Still report coverage when some tests fail
      reportOnFailure: true,
      // Fails the run (and CI) if coverage drops below these. Set to what the suite covered when
      // CI was added; the goal is 80 (75 for branches), so raise them as coverage grows
      thresholds: {
        lines: 75,
        statements: 74,
        functions: 75,
        branches: 70,
      },
      include: ['src/**/*.ts'],
      exclude: [
        'src/**/*.module.ts',
        'src/main.ts',
        'src/**/*.spec.ts',
        'src/**/*.e2e-spec.ts',
        'src/**/*.dto.ts',
        'src/**/*.entity.ts',
        'src/**/*.interface.ts',
        'src/**/*.enum.ts',
        'src/migrations/**',
        'src/seeders/**',
        'src/scripts/**',
        'src/test-utils/**',
      ],
    },
  },
});
