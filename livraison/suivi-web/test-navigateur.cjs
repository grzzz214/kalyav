const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
// Lancement : node suivi-web/test-navigateur.cjs (nécessite Playwright et Chromium installés).
const SITE = __dirname;
const API_PORT = 8121, SITE_PORT = 8122;
const etat = {
  Ab3dE5gH9kLm: { societe: 'Kalyav <img src=x onerror="window.pirate=1">', prenomLivreur: 'Karim', etat: 'en_route', heureArrivee: '14 h 32', distanceKm: 1.24, ageDernierePositionS: 12, consigneEnregistree: false, reponse: null, lienConfidentialite: 'https://kalyav.exemple/confidentialite' },
  Termine00000: { societe: 'Kalyav', prenomLivreur: 'Karim', etat: 'termine', heureArrivee: null, distanceKm: null, ageDernierePositionS: null, consigneEnregistree: false, reponse: null, lienConfidentialite: 'javascript:alert(1)' },
};
const recus = [];
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET, POST, OPTIONS', 'access-control-allow-headers': 'content-type, accept' };
http.createServer((req, res) => {
  const slug = req.url.split('?')[0].split('/').pop();
  if (req.method === 'OPTIONS') { res.writeHead(204, CORS); return res.end(); }
  const v = etat[slug];
  if (!v) { res.writeHead(404, { ...CORS, 'content-type': 'application/json' }); return res.end('{"erreur":"lien inconnu"}'); }
  if (req.method === 'POST') {
    let corps = '';
    req.on('data', (c) => (corps += c));
    req.on('end', () => {
      const d = JSON.parse(corps); recus.push(d);
      if (d.action === 'reponse') v.reponse = d.reponse;
      if (d.action === 'consigne') v.consigneEnregistree = true;
      res.writeHead(200, { ...CORS, 'content-type': 'application/json' }); res.end('{"ok":true}');
    });
    return;
  }
  res.writeHead(200, { ...CORS, 'content-type': 'application/json' }); res.end(JSON.stringify(v));
}).listen(API_PORT);
http.createServer((req, res) => {
  const fichier = req.url.split(/[?#]/)[0] === '/' ? 'index.html' : req.url.split(/[?#]/)[0].slice(1);
  let contenu = fs.readFileSync(path.join(SITE, path.basename(fichier)), 'utf8');
  if (fichier === 'index.html') {
    contenu = contenu.replace('https://REF_PROJET.supabase.co/functions/v1/suivi', `http://localhost:${API_PORT}/functions/v1/suivi`)
      .replace('connect-src https:;', `connect-src https: http://localhost:${API_PORT};`);
  }
  const type = fichier.endsWith('.js') ? 'text/javascript' : fichier.endsWith('.css') ? 'text/css' : 'text/html';
  res.writeHead(200, { 'content-type': `${type}; charset=utf-8` }); res.end(contenu);
}).listen(SITE_PORT);

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 390, height: 760 }, deviceScaleFactor: 2 });
  const erreurs = [];
  page.on('pageerror', (e) => erreurs.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') erreurs.push(m.text()); });
  const ok = (cond, msg) => { if (!cond) { console.log('ÉCHEC :', msg); process.exitCode = 1; } else console.log('ok -', msg); };

  await page.goto(`http://localhost:${SITE_PORT}/#Ab3dE5gH9kLm`);
  await page.getByText('Arrivée estimée de Karim').waitFor({ timeout: 5000 });
  ok(await page.getByText('14 h 32').isVisible(), 'heure d’arrivée affichée');
  ok(await page.getByText('1,2 km').count() > 0, 'distance affichée');
  ok((await page.locator('img').count()) === 0 && !(await page.evaluate(() => window.pirate)), 'nom de société piégé affiché comme texte, aucune injection');
  await page.screenshot({ path: require('os').tmpdir() + '/suivi-en-route.png' });
  await page.getByRole('button', { name: 'Je serai présent' }).click();
  await page.getByText('Présence confirmée, merci.').waitFor({ timeout: 5000 });
  ok(recus.some((r) => r.action === 'reponse' && r.reponse === 'present'), 'réponse « présent » envoyée à l’API');
  await page.fill('#consigne', 'Code 4B12, laisser au gardien');
  await page.getByRole('button', { name: 'Envoyer au livreur' }).click();
  await page.getByText('Consigne transmise au livreur.').waitFor({ timeout: 5000 });
  ok(recus.some((r) => r.action === 'consigne' && r.consigne === 'Code 4B12, laisser au gardien'), 'consigne envoyée');
  await page.screenshot({ path: require('os').tmpdir() + '/suivi-repondu.png' });

  await page.goto(`http://localhost:${SITE_PORT}/?s=Termine00000`);
  await page.getByText('Ce lien a expiré').waitFor({ timeout: 5000 });
  ok(await page.getByText('Votre livraison est terminée.').isVisible(), 'lien expiré après la livraison (paramètre ?s=)');
  ok((await page.getByRole('link', { name: 'Vos données personnelles' }).getAttribute('href')) === '#', 'lien « javascript: » neutralisé');

  // Variante « #/code » (URL_SUIVI terminée par « #/ ») : même page.
  await page.goto(`http://localhost:${SITE_PORT}/#/Ab3dE5gH9kLm`);
  await page.getByText('Arrivée estimée de Karim').waitFor({ timeout: 5000 });
  ok(true, 'lien « #/code » toléré');

  await page.goto(`http://localhost:${SITE_PORT}/#Inconnu00000`);
  await page.getByText('Lien inconnu').waitFor({ timeout: 5000 });
  ok(true, 'lien inconnu');
  await page.goto(`http://localhost:${SITE_PORT}/#../../etc`);
  await page.getByText('Ce lien de suivi est incomplet.').waitFor({ timeout: 5000 });
  ok(true, 'identifiant malformé refusé sans appel à l’API');

  // Le seul message console toléré : le 404 renvoyé par l'API pour le « lien inconnu » ci-dessus.
  const inattendues = erreurs.filter((e) => !e.includes('404'));
  ok(inattendues.length === 0, `aucune erreur JavaScript${inattendues.length ? ` : ${inattendues.join(' | ')}` : ' (hors le 404 attendu du lien inconnu)'}`);
  await browser.close();
  process.exit(process.exitCode ?? 0);
})().catch((e) => { console.error(e); process.exit(1); });
