import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    // Keep test output clean: silence the pino logger.
    env: { LOG_LEVEL: 'silent' },
  },
});
