import { fileURLToPath } from 'url';
import { defineConfig } from 'vitest/config';

// Runs the unit and e2e suites together so coverage is reported for the whole server
export default defineConfig({
  resolve: {
    // Tests run the grading core from source, so they don't need it built first
    alias: {
      '@stepladder/grading-core': fileURLToPath(
        new URL('../packages/grading-core/src/index.ts', import.meta.url),
      ),
    },
  },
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
      // Fails the run if coverage drops below these. Start point; raise as coverage grows
      thresholds: {
        lines: 80,
        statements: 80,
        functions: 80,
        branches: 75,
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
