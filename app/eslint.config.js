// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');
const prettierConfig = require('eslint-config-prettier');

module.exports = defineConfig([
  expoConfig,
  prettierConfig,
  {
    rules: {
      // A transaction's body runs its statements through its `tx`. The database itself waits for
      // that transaction to finish, so using it in the body never returns (src/db/transactions.ts).
      'no-restricted-syntax': [
        'error',
        {
          selector:
            "CallExpression[callee.property.name='withTransactionAsync'] > :function Identifier[name='db']",
          message:
            'Inside a transaction, run statements through its `tx`: `db` waits for this transaction to finish.',
        },
      ],
    },
  },
  {
    ignores: ['dist/*', '.expo/*', '.run-ts/*', 'ios/*', 'android/*', 'expo-env.d.ts'],
  },
]);
