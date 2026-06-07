// Flat ESLint config — standard ready-made recommended sets, not hand-tuned rules.
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import prettier from 'eslint-config-prettier';

export default tseslint.config(
  {
    ignores: ['node_modules', 'dist', 'coverage', 'data'],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  prettier,
  {
    rules: {
      // The handover must use the structured logger, never raw console.
      'no-console': 'error',
    },
  },
  {
    // The CLI/server entrypoint is allowed to write to stdout directly.
    files: ['src/index.ts'],
    rules: {
      'no-console': 'off',
    },
  },
);
