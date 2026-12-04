import { randomUUID } from 'expo-crypto';

/** UUID v4 généré sur le téléphone : il sert de clé d'idempotence côté serveur. */
export function nouvelId(): string {
  return randomUUID();
}
