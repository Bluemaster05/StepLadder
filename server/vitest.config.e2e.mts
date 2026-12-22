import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['test/**/*.e2e-spec.ts'],
    root: './',
    fileParallelism: false,
    testTimeout: 30000,
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov', 'html'],
      reportsDirectory: './coverage',
      include: ['src/**/*.{ts,tsx}'],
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
  plugins: [
    swc.vite({
      module: { type: 'es6' },
      // Email templates (src/mail/templates) are React components
      jsc: { transform: { react: { runtime: 'automatic' } } },
    }),
  ],
});
