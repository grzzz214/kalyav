/** Horodatage ISO 8601 avec le fuseau local du téléphone, ex. 2026-12-04T14:32:10.123+01:00. */
export function isoLocal(d: Date): string {
  const pad = (n: number, l = 2) => String(Math.trunc(Math.abs(n))).padStart(l, '0');
  const decalage = -d.getTimezoneOffset();
  const signe = decalage >= 0 ? '+' : '-';
  return (
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` +
    `T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}` +
    `${signe}${pad(decalage / 60)}:${pad(decalage % 60)}`
  );
}

/** « 14 h 32 » en heure locale du téléphone. */
export function heureCourte(ms: number): string {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}\u00a0h\u00a0${String(d.getMinutes()).padStart(2, '0')}`;
}

export function dureeCourte(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  if (m < 60) return `${m}\u00a0min`;
  return `${Math.floor(m / 60)}\u00a0h\u00a0${String(m % 60).padStart(2, '0')}`;
}
