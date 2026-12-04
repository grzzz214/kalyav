// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    // Les fonctions serveur tournent sous Deno (imports jsr:/npm:) : vérifiées à part.
    ignores: ['dist/*', 'supabase/functions/*/index.ts', 'supabase/functions/**/*.deno.ts', 'suivi-web/*'],
  },
]);
