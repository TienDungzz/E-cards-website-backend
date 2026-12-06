import tseslint from 'typescript-eslint';
import fs from 'node:fs';

const configSource = process.env.PROJECT_STANDARDS_CONFIG || new URL('./project-standards.json', import.meta.url);
const standards = JSON.parse(fs.readFileSync(configSource, 'utf8').replace(/^\uFEFF/, ''));

export function createCodeRules(settings = {}) {
  if (settings === null || typeof settings !== 'object' || Array.isArray(settings)) {
    throw new Error('code must be an object.');
  }
  const max = settings.maxFunctionLines === undefined ? 60 : settings.maxFunctionLines;
  if (!Number.isSafeInteger(max) || max < 1) {
    throw new Error('code.maxFunctionLines must be a positive safe integer.');
  }
  return {
    'max-lines-per-function': ['error', { max, skipBlankLines: false, skipComments: false, IIFEs: true }]
  };
}

export default [
  { ignores: ['**/node_modules/**', '**/dist/**', '**/build/**', '**/coverage/**', '**/.next/**', '**/.nuxt/**', '.npm-cache/**'] },
  {
    files: ['**/*.{js,mjs,cjs,ts}'],
    languageOptions: { ecmaVersion: 'latest', sourceType: 'module' },
    linterOptions: { noInlineConfig: true },
    rules: {
      ...createCodeRules(standards.code),
      quotes: ['error', 'single', { avoidEscape: true }],
      semi: ['error', 'always'],
      indent: ['error', 2, { SwitchCase: 1 }],
      'comma-spacing': ['error', { before: false, after: true }],
      'array-bracket-spacing': ['error', 'never'],
      'object-curly-spacing': ['error', 'always'],
      'keyword-spacing': ['error', { before: true, after: true }],
      'key-spacing': ['error', { beforeColon: false, afterColon: true }],
      'arrow-spacing': ['error', { before: true, after: true }],
      'space-before-blocks': ['error', 'always'],
      'space-infix-ops': 'error',
      'no-multiple-empty-lines': ['error', { max: 1, maxEOF: 0 }],
      'no-trailing-spaces': 'error',
      'eol-last': ['error', 'always'],
      'no-unused-vars': ['error', { argsIgnorePattern: '^_' }]
    }
  },
  {
    files: ['**/*.ts'],
    languageOptions: { parser: tseslint.parser },
    plugins: { '@typescript-eslint': tseslint.plugin },
    rules: {
      'no-unused-vars': 'off',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/ban-ts-comment': ['error', { 'ts-check': false, 'ts-expect-error': true, 'ts-ignore': true, 'ts-nocheck': true }]
    }
  },
  {
    files: ['src/config/**/*.{mjs,ts}', 'src/infrastructure/**/*.{mjs,ts}', 'src/gateways/**/*.{mjs,ts}', 'src/utils/**/*.{mjs,ts}'],
    rules: { 'no-restricted-imports': ['error', { patterns: [{
      group: ['**/routes/**', '**/controllers/**', '**/services/**', '**/repositories/**', '**/middlewares/**'],
      message: 'Configuration, adapters and utilities must not import application layers.'
    }] }] }
  },
  {
    files: ['src/routes/**/*.{mjs,ts}', 'src/controllers/**/*.{mjs,ts}', 'src/services/**/*.{mjs,ts}'],
    rules: { 'no-restricted-syntax': ['error', {
      selector: 'CallExpression[callee.type="MemberExpression"][callee.property.name=/^(query|transaction)$/]',
      message: 'Keep SQL and transaction ownership in repositories; route/service code delegates to them.'
    }] }
  },
  {
    files: ['src/routes/**/*.{mjs,ts}'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [{
        group: ['**/services/**', '**/repositories/**', '**/gateways/**', '**/infrastructure/**'],
        message: 'Routes register validation, middleware and controllers; they do not construct persistence or use cases.'
      }] }],
      'no-restricted-syntax': ['error', {
        selector: 'CallExpression[callee.type="MemberExpression"][callee.property.name=/^(query|transaction)$/]',
        message: 'Routes must not access SQL or transactions.'
      }, {
        selector: 'CallExpression[callee.property.name=/^(get|post|put|patch|delete|head|options)$/] > :matches(ArrowFunctionExpression, FunctionExpression)',
        message: 'HTTP handlers belong in controllers; routes attach named controller methods.'
      }]
    }
  },
  {
    files: ['src/controllers/**/*.{mjs,ts}'], ignores: ['src/controllers/index.{mjs,ts}'],
    rules: { 'no-restricted-imports': ['error', { patterns: [{
      group: ['**/repositories/**', '**/infrastructure/**'],
      message: 'Controllers receive use cases; dependency construction belongs to controllers/index.mjs.'
    }] }] }
  },
  {
    files: ['src/services/**/*.{mjs,ts}', 'src/repositories/**/*.{mjs,ts}', 'src/validation/**/*.{mjs,ts}'],
    rules: { 'no-restricted-imports': ['error', { patterns: [{
      group: ['**/routes/**', '**/controllers/**', '**/middlewares/**'],
      message: 'Business, persistence and validation layers must not depend on the HTTP boundary.'
    }] }] }
  },
  {
    files: ['src/repositories/**/*.{mjs,ts}'],
    rules: { 'no-restricted-imports': ['error', { patterns: [{
      group: ['**/services/**', '**/routes/**', '**/controllers/**', '**/middlewares/**', '**/gateways/**'],
      message: 'Repositories own SQL; accept pure policy/proof callbacks rather than importing services or providers.'
    }] }] }
  },
  {
    files: ['src/validation/**/*.{mjs,ts}'],
    rules: { 'no-restricted-imports': ['error', { patterns: [{
      group: ['**/services/**', '**/repositories/**', '**/gateways/**', '**/infrastructure/**', '**/controllers/**', '**/middlewares/**', '**/routes/**'],
      message: 'Validation defines schemas; it must not depend on use cases, persistence or HTTP handlers.'
    }] }] }
  }
];
