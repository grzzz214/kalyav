/** Heures locales de la société ↔ instants (sans dépendance : Intl suffit, y compris sous Hermes et Deno). */

function decalageMs(instantMs: number, fuseau: string): number {
  const p = new Intl.DateTimeFormat('en-US', {
    timeZone: fuseau,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(new Date(instantMs));
  const v = (t: string) => Number(p.find((x) => x.type === t)?.value ?? 0);
  return Date.UTC(v('year'), v('month') - 1, v('day'), v('hour') % 24, v('minute'), v('second')) - Math.floor(instantMs / 1000) * 1000;
}

/** « 2026-12-04 » + « 09:30 » à Paris → instant (ms). Gère heure d'hiver et d'été. */
export function localVersMs(date: string, heure: string, fuseau = 'Europe/Paris'): number {
  const [a, m, j] = date.split('-').map(Number);
  const [h, mi] = heure.split(':').map(Number);
  const naif = Date.UTC(a ?? 1970, (m ?? 1) - 1, j ?? 1, h ?? 0, mi ?? 0);
  let instant = naif - decalageMs(naif, fuseau);
  instant = naif - decalageMs(instant, fuseau);
  return instant;
}

export function localVersIso(date: string, heure: string, fuseau = 'Europe/Paris'): string {
  return new Date(localVersMs(date, heure, fuseau)).toISOString();
}

/** « 14 h 32 » dans le fuseau de la SOCIÉTÉ (pas celui du navigateur du manager). */
export function heureSociete(instantMs: number, fuseau = 'Europe/Paris'): string {
  const p = new Intl.DateTimeFormat('fr-FR', { timeZone: fuseau, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(instantMs));
  const v = (t: string) => p.find((x) => x.type === t)?.value ?? '00';
  return `${v('hour')}\u00a0h\u00a0${v('minute')}`;
}

/** Date locale (AAAA-MM-JJ) d'un instant dans le fuseau. */
export function dateLocale(instantMs: number, fuseau = 'Europe/Paris'): string {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: fuseau, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(instantMs));
  return p;
}
