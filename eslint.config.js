import eslint from '@eslint/js';
import tseslint from 'typescript-eslint';

const nodeIoModules = ['child_process', 'node:child_process', 'fs', 'node:fs', 'fs/promises', 'node:fs/promises'];

const forbidLayers = (layers, extraPaths = []) => ({
  'no-restricted-imports': [
    'error',
    {
      paths: extraPaths.map((name) => ({
        name,
        message: 'Process and file-system access belongs in src/infrastructure.',
      })),
      patterns: layers.map((layer) => ({
        group: [`**/${layer}`, `**/${layer}/**`],
        message: `This layer must not import from src/${layer}.`,
      })),
    },
  ],
});

export default tseslint.config(
  { ignores: ['dist/**', 'node_modules/**'] },
  eslint.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        projectService: { allowDefaultProject: ['vitest.config.ts'] },
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      'no-console': ['error', { allow: ['error'] }],
    },
  },
  { files: ['**/*.js'], ...tseslint.configs.disableTypeChecked },
  {
    files: ['src/domain/**/*.ts'],
    rules: forbidLayers(['application', 'infrastructure', 'interface'], nodeIoModules),
  },
  {
    files: ['src/application/**/*.ts'],
    rules: forbidLayers(['infrastructure', 'interface'], nodeIoModules),
  },
  {
    files: ['src/infrastructure/**/*.ts'],
    rules: forbidLayers(['interface']),
  },
);
