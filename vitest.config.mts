import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // L'app Livraison (livraison/) a ses propres tests et dépendances.
    exclude: [...configDefaults.exclude, 'livraison/**'],
  },
});
