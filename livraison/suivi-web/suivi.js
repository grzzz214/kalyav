/*
 * Page de suivi client (statique). Lit l'API JSON de la fonction « suivi ».
 * Aucune donnée n'est insérée comme HTML : tout passe par textContent (pas d'injection possible).
 * L'identifiant du lien est lu dans le fragment (#…) : il n'apparaît pas dans les journaux de l'hébergeur.
 */
(function () {
  'use strict';
  var API = (document.querySelector('meta[name="kalyav-api"]') || {}).content || '';
  var page = document.getElementById('page');
  var SLUG = /^[0-9A-Za-z]{12}$/;
  var minuteur = null;

  function lireSlug() {
    // « #code » (format de lienSuivi) ; « #/code » toléré si URL_SUIVI se termine par « #/ ».
    var h = (location.hash || '').replace(/^#\/?/, '');
    if (SLUG.test(h)) return h;
    var q = new URLSearchParams(location.search).get('s') || '';
    return SLUG.test(q) ? q : null;
  }

  function el(balise, attributs, enfants) {
    var n = document.createElement(balise);
    Object.keys(attributs || {}).forEach(function (k) {
      if (k === 'texte') n.textContent = attributs[k];
      else if (k === 'classe') n.className = attributs[k];
      else n.setAttribute(k, attributs[k]);
    });
    (enfants || []).forEach(function (e) { if (e) n.appendChild(e); });
    return n;
  }

  function distance(km) {
    if (km < 1) return Math.max(50, Math.round((km * 1000) / 50) * 50) + ' m';
    return km.toFixed(1).replace('.', ',') + ' km';
  }

  function afficher(enfants) {
    page.textContent = '';
    enfants.forEach(function (e) { if (e) page.appendChild(e); });
  }

  function envoyer(slug, corps, bouton) {
    if (bouton) bouton.disabled = true;
    return fetch(API + '/' + slug + '?format=json', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(corps),
    }).then(function () { return charger(slug); })
      .catch(function () { if (bouton) bouton.disabled = false; });
  }

  function rendre(slug, v) {
    var termine = v.etat === 'termine' || v.etat === 'expire';
    var blocs = [el('p', { classe: 'societe', texte: v.societe })];
    if (termine) {
      blocs.push(el('h1', { texte: 'Ce lien a expiré' }));
      blocs.push(el('p', { classe: 'discret', texte: v.etat === 'termine' ? 'Votre livraison est terminée.' : 'Ce suivi n’est plus disponible.' }));
    } else {
      if (v.etat === 'en_route' && v.heureArrivee) {
        blocs.push(el('p', { classe: 'eta', texte: v.heureArrivee }));
        blocs.push(el('p', { texte: 'Arrivée estimée de ' + v.prenomLivreur + (v.distanceKm != null ? ' · à ' + distance(v.distanceKm) : '') }));
        if (v.ageDernierePositionS != null && v.ageDernierePositionS > 120) {
          blocs.push(el('p', { classe: 'discret', texte: 'Dernière position connue (réseau du livreur interrompu).' }));
        }
      } else {
        blocs.push(el('p', { texte: 'Votre livreur n’est pas encore parti vers chez vous.' }));
      }
      if (v.reponse) {
        blocs.push(el('p', { classe: 'badge', texte: v.reponse === 'present' ? 'Présence confirmée, merci.' : 'Absence notée. Votre livreur est prévenu.' }));
      } else {
        var oui = el('button', { classe: 'ok', type: 'button', texte: 'Je serai présent' });
        var non = el('button', { classe: 'attention', type: 'button', texte: 'Je serai absent' });
        oui.addEventListener('click', function () { envoyer(slug, { action: 'reponse', reponse: 'present' }, oui); });
        non.addEventListener('click', function () { envoyer(slug, { action: 'reponse', reponse: 'absent' }, non); });
        blocs.push(el('div', {}, [oui, non]));
      }
      if (v.consigneEnregistree) {
        blocs.push(el('p', { classe: 'badge', texte: 'Consigne transmise au livreur.' }));
      } else {
        var champ = el('input', { id: 'consigne', maxlength: '280', autocomplete: 'off' });
        var envoi = el('button', { type: 'button', texte: 'Envoyer au livreur' });
        envoi.addEventListener('click', function () {
          var t = champ.value.trim();
          if (t) envoyer(slug, { action: 'consigne', consigne: t }, envoi);
        });
        blocs.push(el('label', { for: 'consigne', texte: 'Digicode, étage, « laisser au gardien »…' }));
        blocs.push(champ);
        blocs.push(envoi);
      }
    }
    var lien = el('a', { href: /^https:\/\//.test(v.lienConfidentialite) ? v.lienConfidentialite : '#', rel: 'noopener', texte: 'Vos données personnelles' });
    blocs.push(el('footer', {}, [lien]));
    afficher(blocs);
    document.title = v.societe + ' · Suivi de livraison';
    if (termine && minuteur) { clearInterval(minuteur); minuteur = null; }
  }

  function charger(slug) {
    return fetch(API + '/' + slug + '?format=json', { headers: { accept: 'application/json' } })
      .then(function (r) {
        if (r.status === 404) throw new Error('inconnu');
        if (!r.ok) throw new Error('indisponible');
        return r.json();
      })
      .then(function (v) { rendre(slug, v); })
      .catch(function (e) {
        afficher([el('h1', { texte: e.message === 'inconnu' ? 'Lien inconnu' : 'Suivi momentanément indisponible' }),
          el('p', { classe: 'erreur', texte: e.message === 'inconnu' ? 'Ce lien de suivi n’existe pas ou a expiré.' : 'Réessayez dans quelques instants.' })]);
      });
  }

  // Un autre lien ouvert dans le même onglet (seul le fragment change) : on repart de zéro.
  window.addEventListener('hashchange', function () { location.reload(); });

  var slug = lireSlug();
  if (!slug || !/^https?:\/\//.test(API)) {
    afficher([el('h1', { texte: 'Lien inconnu' }), el('p', { classe: 'erreur', texte: 'Ce lien de suivi est incomplet.' })]);
    return;
  }
  charger(slug);
  minuteur = setInterval(function () { charger(slug); }, 30000);
})();
