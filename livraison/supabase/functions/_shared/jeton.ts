/**
 * Signature HMAC-SHA256 (Web Crypto, identique sous Deno et Node) : protège
 * l'adresse de retour donnée au fournisseur télécom contre les appels forgés.
 * Aucun import (voir contract.ts).
 */

const encodeur = new TextEncoder();

async function cle(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', encodeur.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
}

function base64url(octets: Uint8Array): string {
  let s = '';
  for (const o of octets) s += String.fromCharCode(o);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function signer(message: string, secret: string): Promise<string> {
  if (secret.length < 32) throw new Error('Secret trop court (32 caractères minimum)');
  const signature = await crypto.subtle.sign('HMAC', await cle(secret), encodeur.encode(message));
  return base64url(new Uint8Array(signature));
}

/** Comparaison en temps constant (pas de fuite d'information par la durée). */
export async function verifier(message: string, signature: string, secret: string): Promise<boolean> {
  const attendue = await signer(message, secret);
  if (attendue.length !== signature.length) return false;
  let difference = 0;
  for (let i = 0; i < attendue.length; i++) difference |= attendue.charCodeAt(i) ^ signature.charCodeAt(i);
  return difference === 0;
}

/** Empreinte SHA-256 en hexadécimal (codes d'activation). */
export async function empreinteSha256(texte: string): Promise<string> {
  const h = await crypto.subtle.digest('SHA-256', encodeur.encode(texte));
  return Array.from(new Uint8Array(h), (o) => o.toString(16).padStart(2, '0')).join('');
}

/** « ab12c-3de45 » → « AB12C3DE45 ». */
export function normaliserCodeActivation(brut: unknown): string | null {
  if (typeof brut !== 'string') return null;
  const c = brut.toUpperCase().replace(/[\s-]/g, '');
  return /^[0-9A-F]{10}$/.test(c) ? c : null;
}
