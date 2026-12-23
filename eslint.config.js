import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      'dist',
      '.wrangler',
      'node_modules',
      'reference',
      'playwright-report',
      'test-results',
      '.cursor',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
    },
  },
  { files: ['src/web/**'], languageOptions: { globals: globals.browser } },
  {
    files: ['scripts/**', '*.config.*', 'test/**'],
    languageOptions: { globals: globals.node },
  },
);
