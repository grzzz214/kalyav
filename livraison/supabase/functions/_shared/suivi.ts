/**
 * Page de suivi client (spec : « page web sans appli, lien qui expire à la livraison »).
 * Rendu pur et testable ; la fonction serveur `suivi` ne fait que lire la base et appeler ceci.
 *
 * Choix MVP (PROPOSITION) : pas de carte. La page affiche l'heure d'arrivée et la
 * distance restante, mises à jour toutes les 30 s. Moins de données exposées, aucun
 * tiers chargé (pas de fournisseur de tuiles qui verrait l'adresse IP du client).
 */

export type EtatSuivi = 'en_attente' | 'en_route' | 'termine' | 'expire';

export interface VueSuivi {
  societe: string;
  prenomLivreur: string;
  etat: EtatSuivi;
  heureArrivee: string | null;
  distanceKm: number | null;
  /** Âge de la dernière position, en secondes. Au-delà de 120 s : « dernière position connue ». */
  ageDernierePositionS: number | null;
  consigneEnregistree: boolean;
  reponse: 'present' | 'absent' | null;
  lienConfidentialite: string;
}

const ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';

/** Identifiant court et non devinable du lien (≈ 71 bits pour 12 caractères). */
export function genererSlug(longueur = 12): string {
  const octets = new Uint8Array(longueur * 2);
  crypto.getRandomValues(octets);
  let s = '';
  for (const o of octets) {
    if (o >= 248) continue; // rejet pour éviter le biais modulo (248 = 4 × 62)
    s += ALPHABET[o % 62];
    if (s.length === longueur) return s;
  }
  return s.length === longueur ? s : s + genererSlug(longueur - s.length);
}

export function slugValide(s: string): boolean {
  return /^[0-9A-Za-z]{12}$/.test(s);
}

/**
 * Lien envoyé au client. `base` = secret URL_SUIVI, selon l'hébergement de la page :
 * - page statique (suivi-web/) : `https://suivi.exemple.fr/#` → `…/#<code>` ;
 * - fonction `suivi` derrière un domaine personnalisé : `https://…/functions/v1/suivi` → `…/suivi/<code>`.
 * `#`, `?` et `=` sont dans l'alphabet GSM-7 : pas de surcoût SMS.
 */
export function lienSuivi(base: string, slug: string): string {
  const b = base.trim();
  if (!b) throw new Error('URL_SUIVI manquante : aucun lien de suivi possible');
  if (!b.startsWith('https://')) throw new Error('URL_SUIVI doit commencer par https://');
  return /[#=/]$/.test(b) ? b + slug : `${b}/${slug}`;
}

export function echapperHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);
}

/** Consigne d'accès saisie par le client : texte court, sans caractères de contrôle. */
export function nettoyerConsigne(brut: unknown): string | null {
  if (typeof brut !== 'string') return null;
  // eslint-disable-next-line no-control-regex
  const t = brut.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  if (t.length === 0) return null;
  return t.slice(0, 280);
}

function formaterDistance(km: number): string {
  if (km < 1) return `${Math.max(50, Math.round((km * 1000) / 50) * 50)} m`;
  return `${km.toFixed(1).replace('.', ',')} km`;
}

export function rendreSuiviHtml(v: VueSuivi, urlAction: string): string {
  const e = echapperHtml;
  const titre = `${e(v.societe)} · Suivi de livraison`;
  let corps: string;
  if (v.etat === 'expire' || v.etat === 'termine') {
    corps = `<h1>Ce lien a expiré</h1><p>${v.etat === 'termine' ? 'Votre livraison est terminée.' : 'Ce suivi n’est plus disponible.'}</p>`;
  } else {
    const ancienne = v.ageDernierePositionS !== null && v.ageDernierePositionS > 120;
    const arrivee =
      v.etat === 'en_route' && v.heureArrivee
        ? `<p class="eta">${e(v.heureArrivee)}</p><p>Arrivée estimée de ${e(v.prenomLivreur)}${
            v.distanceKm !== null ? ` · à ${e(formaterDistance(v.distanceKm))}` : ''
          }</p>${ancienne ? '<p class="note">Dernière position connue (réseau du livreur interrompu).</p>' : ''}`
        : `<p>Votre livreur n’est pas encore parti vers chez vous.</p>`;
    const reponse =
      v.reponse === null
        ? `<form method="post" action="${e(urlAction)}"><input type="hidden" name="action" value="reponse">
<button name="reponse" value="present" class="ok">Je serai présent</button>
<button name="reponse" value="absent" class="warn">Je serai absent</button></form>`
        : `<p class="badge">${v.reponse === 'present' ? 'Présence confirmée, merci.' : 'Absence notée. Votre livreur est prévenu.'}</p>`;
    const consigne = v.consigneEnregistree
      ? '<p class="badge">Consigne transmise au livreur.</p>'
      : `<form method="post" action="${e(urlAction)}"><input type="hidden" name="action" value="consigne">
<label for="c">Digicode, étage, « laisser au gardien »…</label>
<input id="c" name="consigne" maxlength="280" autocomplete="off" required>
<button>Envoyer au livreur</button></form>`;
    corps = `${arrivee}${reponse}${consigne}`;
  }
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
${v.etat === 'en_route' || v.etat === 'en_attente' ? '<meta http-equiv="refresh" content="30">' : ''}
<meta name="robots" content="noindex,nofollow"><meta name="referrer" content="no-referrer">
<title>${titre}</title>
<style>body{font-family:system-ui,sans-serif;background:#F4F5F7;color:#121417;margin:0;padding:24px;max-width:480px}
h1{font-size:22px}.eta{font-size:48px;font-weight:800;margin:8px 0;font-variant-numeric:tabular-nums}
button{font-size:18px;padding:14px 18px;border-radius:12px;border:0;margin:6px 6px 6px 0;background:#2F80ED;color:#fff}
.ok{background:#2EA043}.warn{background:#F2A900;color:#121417}input{font-size:18px;padding:12px;width:100%;box-sizing:border-box;border-radius:10px;border:1px solid #c9ccd1}
label{display:block;margin:16px 0 6px}.badge{background:#e3f1e6;padding:10px 12px;border-radius:10px}.note{color:#555}footer{margin-top:32px;font-size:13px}</style>
</head><body><p><strong>${e(v.societe)}</strong></p>${corps}
<footer><a href="${e(v.lienConfidentialite)}">Vos données personnelles</a></footer></body></html>`;
}
