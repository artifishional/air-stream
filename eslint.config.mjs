import js from '@eslint/js'
import globals from 'globals'
import { configs, plugins } from 'eslint-config-airbnb-extended'

export default [

  {
    ignores: ['node_modules/', 'dist/', 'build/'],
  },

  js.configs.recommended,
  plugins.stylistic,
  plugins.importX,
  plugins.node,

  ...configs.base.recommended,
  ...configs.node.recommended,

  {
    files: ['**/*.{js,mjs,cjs}'],

    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      parserOptions: {
        ecmaVersion: 'latest',
        sourceType: 'module',
      },
      globals: {
        ...globals.node,
        ...globals.es2021,
        ...globals.jest,
        globalThis: 'readonly',
      },
    },

    settings: {
      'import-x/resolver': {
        node: {
          extensions: ['.js', '.mjs', '.cjs', '.json'],
        },
      },
    },

    rules: {
      '@stylistic/semi': ['error', 'never'],
      'no-restricted-syntax': 'off',
      'default-param-last': 'off',
      'import-x/prefer-default-export': 'off',
      'no-shadow': ['error', { allow: ['_'] }],

      // Обязательное указание расширений файлов в ESM-импортах
      'import-x/extensions': [
        'error',
        'ignorePackages',
        {
          js: 'always',
          mjs: 'always',
          cjs: 'always',
        },
      ],

      // Разрешаем явный импорт /index.mjs и /index.js (нужно для Node.js ESM)
      'import-x/no-useless-path-segments': [
        'error',
        {
          noUselessIndex: false,
        },
      ],
    },
  },
]
