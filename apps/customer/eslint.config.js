// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*'],
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/**/*.test.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'react-native-reanimated',
              importNames: ['useReducedMotion'],
              message:
                "Use useReducedMotion from '@citius/ui': Reanimated's reads Reduce Motion once at launch, so the app would disagree with ThemeProvider after the setting changes.",
            },
          ],
        },
      ],
    },
  },
]);
