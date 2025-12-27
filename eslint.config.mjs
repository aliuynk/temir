// For more info, see https://github.com/storybookjs/eslint-plugin-storybook#configuration-flat-config-format
import storybook from 'eslint-plugin-storybook';

import js from '@eslint/js';
import tsParser from '@typescript-eslint/parser';
import tsPlugin from '@typescript-eslint/eslint-plugin';
import importPlugin from 'eslint-plugin-import';
import unusedImports from 'eslint-plugin-unused-imports';
import prettierConfig from 'eslint-config-prettier';
import globals from 'globals';

const ignores = {
  ignores: ['**/dist/**', '**/build/**', '**/.turbo/**', '**/node_modules/**'],
};

const baseTypescriptConfig = {
  files: ['**/*.{ts,tsx,js,jsx}'],
  languageOptions: {
    parser: tsParser,
    parserOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
    },
    globals: {
      ...globals.node,
      ...globals.browser,
    },
  },
  settings: {
    'import/resolver': {
      typescript: {},
    },
  },
  plugins: {
    '@typescript-eslint': tsPlugin,
    'unused-imports': unusedImports,
  },
  rules: {
    'no-console': ['warn', { allow: ['warn', 'error'] }],
    'no-unused-vars': 'off',
    '@typescript-eslint/consistent-type-imports': 'warn',
    '@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_' }],
    'unused-imports/no-unused-imports': 'error',
    'import/order': [
      'warn',
      {
        'newlines-between': 'always',
        groups: ['builtin', 'external', 'internal', ['parent', 'sibling', 'index']],
        alphabetize: { order: 'asc', caseInsensitive: true },
        pathGroupsExcludedImportTypes: ['builtin'],
      },
    ],
  },
};

const typescriptOverrides = {
  files: ['**/*.{ts,tsx}'],
  rules: {
    // TypeScript handles undefined checks; ESLint's no-undef is not type-aware.
    'no-undef': 'off',
  },
};

const storybookOverrides = {
  files: ['**/*.stories.{ts,tsx,js,jsx}', '**/src/stories/**/*.{ts,tsx,js,jsx}'],
  rules: {
    // Storybook 8 uses renderer packages; the plugin rule is too strict for our setup.
    'storybook/no-renderer-packages': 'off',
  },
};

export default [
  ignores,
  js.configs.recommended,
  importPlugin.flatConfigs.recommended,
  importPlugin.flatConfigs.typescript,
  baseTypescriptConfig,
  typescriptOverrides,
  prettierConfig,
  ...storybook.configs['flat/recommended'],
  storybookOverrides,
];
