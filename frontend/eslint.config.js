import globals from 'globals';
import react from 'eslint-plugin-react';

const rules = { 'no-undef': 'error', 'no-unused-vars': ['error', { args: 'after-used' }] };

export default [
  { ignores: ['**/node_modules/**', '**/dist/**', 'backend/media/**'] },
  {
    files: ['backend/*.js'],
    languageOptions: { sourceType: 'commonjs', globals: globals.node },
    rules,
  },
  {
    files: ['frontend/vite.config.js'],
    languageOptions: { globals: globals.node },
    rules,
  },
  {
    files: ['frontend/src/**/*.{js,jsx}'],
    languageOptions: {
      globals: globals.browser,
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    plugins: { react },
    rules: { ...rules, 'react/jsx-uses-vars': 'error', 'react/jsx-no-undef': 'error' },
  },
];
