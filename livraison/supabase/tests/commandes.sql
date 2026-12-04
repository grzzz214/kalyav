-- Tests des commandes, colis et scans (après les autres suites, sur les mêmes données).
\set ON_ERROR_STOP on
\set QUIET on

reset role;
insert into auth.users (id) values ('a0000000-0000-4000-8000-00000000adad');
insert into public.profils (id, societe_id, role) values ('a0000000-0000-4000-8000-00000000adad', 'a0000000-0000-4000-8000-000000000001', 'admin');

-- ---------------------------------------------------------------------------
-- Expéditeur et clé d'API : créée par l'admin seul, montrée une fois, stockée hachée
-- ---------------------------------------------------------------------------
set role authenticated;
set request.jwt.claim.sub = 'a0000000-0000-4000-8000-00000000eeee';
select public.creer_expediteur('Boutique Nantaise') as expediteur \gset
do $$
begin
  begin
    perform public.creer_cle_api((select id from public.expediteurs where nom = 'Boutique Nantaise'));
    assert false, 'un manager ne crée pas de clé d''API';
  exception when raise_exception then null;
  end;
end $$;
set request.jwt.claim.sub = 'a0000000-0000-4000-8000-00000000adad';
select public.creer_cle_api(:'expediteur') as cle \gset
reset role;
select (:'cle' ~ '^kx_[0-9a-f]{64}$') as format_ok \gset
\if :format_ok
\else
  \echo 'ÉCHEC : format de clé'
  select 1/0;
\endif
select count(*) = 1 as empreinte_ok from public.expediteurs
  where id = :'expediteur' and cle_api_empreinte = encode(sha256(convert_to(:'cle', 'UTF8')), 'hex') and cle_api_debut = left(:'cle', 11) \gset
\if :empreinte_ok
\else
  \echo 'ÉCHEC : la base garde l''empreinte, jamais la clé'
  select 1/0;
\endif

-- ---------------------------------------------------------------------------
-- API (rôle serveur) : réception idempotente, mise à jour, conflits
-- ---------------------------------------------------------------------------
select public.expediteur_par_cle(encode(sha256(convert_to(:'cle', 'UTF8')), 'hex')) = :'expediteur' as cle_reconnue \gset
\if :cle_reconnue
\else
  \echo 'ÉCHEC : clé non reconnue'
  select 1/0;
\endif
do $$
declare
  v_exp uuid := (select id from public.expediteurs where nom = 'Boutique Nantaise');
  r jsonb;
  cmd jsonb := '{"reference":"CMD-1","destinataire":{"nom":"Mme Durand","telephone":"+33639980011","smsSeulement":false},
    "adresse":"9 rue Kervégan","codePostal":"44000","ville":"Nantes","dateSouhaitee":null,"creneau":{"debut":"09:00","fin":"12:00"},
    "consignes":"Sonner deux fois","attributs":["fragile"],"colis":[{"codeBarres":"KX-API-1","poidsKg":2},{"codeBarres":"KX-API-2","poidsKg":null}]}';
begin
  r := public.recevoir_commande(v_exp, cmd);
  assert (r ->> 'nouvelle')::boolean and not (r ->> 'conflit')::boolean, format('commande créée : %s', r);
  r := public.recevoir_commande(v_exp, jsonb_set(jsonb_set(cmd, '{adresse}', '"10 rue Kervégan"'), '{colis}', '[{"codeBarres":"KX-API-1"}]'));
  assert not (r ->> 'nouvelle')::boolean, 'même référence : mise à jour, pas de doublon';
  assert (select count(*) from public.commandes where reference = 'CMD-1') = 1, 'une seule commande CMD-1';
  assert (select adresse from public.commandes where reference = 'CMD-1') = '10 rue Kervégan', 'adresse mise à jour';
  assert (select count(*) from public.colis k join public.commandes c on c.id = k.commande_id where c.reference = 'CMD-1') = 1, 'colis remplacés';
  r := public.recevoir_commande(v_exp, jsonb_set(jsonb_set(cmd, '{reference}', '"CMD-2"'), '{colis}', '[{"codeBarres":"KX-API-2"}]'));
  assert (r ->> 'nouvelle')::boolean, 'CMD-2 créée';
  begin
    perform public.recevoir_commande(v_exp, jsonb_set(jsonb_set(cmd, '{reference}', '"CMD-3"'), '{colis}', '[{"codeBarres":"KX-API-1"}]'));
    assert false, 'code-barres déjà porté par une autre commande : refusé';
  exception when raise_exception then null;
  end;
  assert (select supprimer_telephone_le from public.clients cl join public.commandes c on c.client_id = cl.id where c.reference = 'CMD-1')
      = current_date + 30, 'numéro du destinataire avec date d''effacement (30 jours)';
  r := public.etat_commande(v_exp, 'CMD-1');
  assert r ->> 'statut' = 'a_planifier' and r -> 'colis' -> 0 ->> 'statut' = 'annonce', format('état vu par l''expéditeur : %s', r);
  r := public.annuler_commande(v_exp, 'CMD-2');
  assert r ->> 'statut' = 'annulee', 'annulation tant que non planifiée';
end $$;

-- Les fonctions de l'API ne sont pas appelables depuis une app.
set role authenticated;
set request.jwt.claim.sub = 'a0000000-0000-4000-8000-00000000eeee';
do $$
begin
  begin
    perform public.expediteur_par_cle('x');
    assert false, 'expediteur_par_cle réservée au serveur';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.recevoir_commande(gen_random_uuid(), '{}'::jsonb);
    assert false, 'recevoir_commande réservée au serveur';
  exception when insufficient_privilege then null;
  end;
end $$;

-- ---------------------------------------------------------------------------
-- Réception au dépôt (douchette) : annoncé → au dépôt ; doublon et code inconnu signalés
-- ---------------------------------------------------------------------------
do $$
declare r jsonb;
begin
  r := public.scanner_colis(' kx-api-1' || chr(13));
  assert r ->> 'resultat' = 'ok' and r ->> 'etape' = 'reception' and r ->> 'statut' = 'au_depot', format('réception : %s', r);
  assert r ->> 'reference' = 'CMD-1' and r ->> 'expediteur' = 'Boutique Nantaise', 'la console affiche la commande scannée';
  r := public.scanner_colis('KX-API-1');
  assert r ->> 'resultat' = 'deja_fait', 'deuxième lecture : déjà reçu';
  r := public.scanner_colis('INCONNU-404');
  assert r ->> 'resultat' = 'inconnu', 'code inconnu signalé';
  assert (select count(*) from public.scans where code in ('KX-API-1', 'INCONNU-404')) = 3, 'chaque lecture est historisée';
end $$;

-- ---------------------------------------------------------------------------
-- Import : une commande de l'API + une ligne CSV (nouvelle commande, colis créés)
-- ---------------------------------------------------------------------------
select public.importer_tournee(jsonb_build_object(
  'depot_id', 'a0000000-0000-4000-8000-0000000000d1', 'date', current_date, 'nom', 'Nantes Commandes', 'heure_debut_prevue', now(),
  'arrets', jsonb_build_array(
    jsonb_build_object('ordre', 1, 'commande_id', (select id from public.commandes where reference = 'CMD-1'),
      'adresse', '10 rue Kervégan', 'ville', 'Nantes', 'lat', 47.2128, 'lon', -1.5545, 'creneau_debut', now(), 'creneau_fin', now() + interval '3 hours',
      'client_nom', 'Mme Durand', 'colis', '{"nombre":1,"poidsKg":2,"references":["KX-API-1"]}'::jsonb),
    jsonb_build_object('ordre', 2, 'expediteur', 'Boutique Nantaise', 'commande', 'CSV-1',
      'adresse', '2 quai de la Fosse', 'ville', 'Nantes', 'lat', 47.2102, 'lon', -1.5655, 'creneau_debut', now(), 'creneau_fin', now() + interval '3 hours',
      'client_nom', 'Mme Garcia', 'telephone', '+33639980012', 'colis', '{"nombre":2,"poidsKg":null,"references":["csv-a","csv-b"]}'::jsonb)
  ))) as tournee_commandes \gset
do $$
begin
  assert (select statut from public.commandes where reference = 'CMD-1') = 'planifiee', 'commande API planifiée';
  assert (select a.ordre from public.commandes c join public.arrets a on a.id = c.arret_id where c.reference = 'CMD-1') = 1, 'liée à son arrêt';
  assert (select count(*) from public.expediteurs where nom = 'Boutique Nantaise') = 1, 'expéditeur du CSV reconnu (pas de doublon)';
  assert (select count(*) from public.colis k join public.commandes c on c.id = k.commande_id where c.reference = 'CSV-1' and k.code_barres in ('CSV-A', 'CSV-B')) = 2,
    'ligne CSV : commande et colis créés (codes en majuscules)';
  begin
    perform public.importer_tournee(jsonb_build_object('depot_id', 'a0000000-0000-4000-8000-0000000000d1', 'date', current_date, 'nom', 'Doublon',
      'heure_debut_prevue', now(), 'arrets', jsonb_build_array(jsonb_build_object('ordre', 1, 'commande_id', (select id from public.commandes where reference = 'CMD-1'),
      'adresse', 'x', 'ville', 'Nantes', 'lat', 47.2, 'lon', -1.5, 'creneau_debut', now(), 'creneau_fin', now() + interval '1 hour', 'client_nom', 'x'))));
    assert false, 'une commande déjà planifiée ne se replanifie pas par l''import';
  exception when raise_exception then null;
  end;
  begin
    perform public.importer_tournee(jsonb_build_object('depot_id', 'a0000000-0000-4000-8000-0000000000d1', 'date', current_date, 'nom', 'Doublon CSV',
      'heure_debut_prevue', now(), 'arrets', jsonb_build_array(jsonb_build_object('ordre', 1, 'expediteur', 'Boutique Nantaise', 'commande', 'CSV-1',
      'adresse', 'x', 'ville', 'Nantes', 'lat', 47.2, 'lon', -1.5, 'creneau_debut', now(), 'creneau_fin', now() + interval '1 hour', 'client_nom', 'x'))));
    assert false, 'le même fichier importé deux fois : refusé';
  exception when raise_exception then null;
  end;
  perform public.affecter_tournee((select id from public.tournees where nom = 'Nantes Commandes'), 'a0000000-0000-4000-8000-0000000000a2', 'a0000000-0000-4000-8000-0000000000c9');
  perform public.publier_tournee((select id from public.tournees where nom = 'Nantes Commandes'));
end $$;

-- ---------------------------------------------------------------------------
-- Livreur : chargement, livraison avec scan, échec ; il ne lit jamais les commandes
-- ---------------------------------------------------------------------------
set request.jwt.claim.sub = 'a0000000-0000-4000-8000-00000000aa02';
do $$
declare
  r jsonb;
  t text := (select id::text from public.tournees where nom = 'Nantes Commandes');
  a1 text := (select id::text from public.arrets where tournee_id = (select id from public.tournees where nom = 'Nantes Commandes') and ordre = 1);
  a2 text := (select id::text from public.arrets where tournee_id = (select id from public.tournees where nom = 'Nantes Commandes') and ordre = 2);
  l text := 'a0000000-0000-4000-8000-0000000000a2';
  ev jsonb := jsonb_build_object('livreur_id', l, 'tournee_id', t, 'horodatage_appareil', now()::text, 'position', null);
begin
  assert (select count(*) from public.commandes) = 0 and (select count(*) from public.colis) = 0, 'livreur : ni commandes ni colis lisibles';
  r := public.inserer_evenements(jsonb_build_array(
    ev || jsonb_build_object('id', gen_random_uuid(), 'type', 'colis_scanne', 'donnees', '{"code":"KX-API-1","etape":"chargement"}'::jsonb),
    ev || jsonb_build_object('id', gen_random_uuid(), 'type', 'colis_scanne', 'donnees', '{"code":"CSV-A","etape":"chargement"}'::jsonb),
    ev || jsonb_build_object('id', gen_random_uuid(), 'type', 'colis_scanne', 'donnees', '{"code":"ETRANGER-1","etape":"chargement"}'::jsonb),
    ev || jsonb_build_object('id', gen_random_uuid(), 'type', 'arret_depart', 'arret_id', a1, 'donnees', jsonb_build_object('heure_arrivee_estimee', now()::text)),
    ev || jsonb_build_object('id', gen_random_uuid(), 'type', 'colis_scanne', 'arret_id', a1, 'donnees', '{"code":"KX-API-1","etape":"livraison"}'::jsonb),
    ev || jsonb_build_object('id', gen_random_uuid(), 'type', 'livraison_ok', 'arret_id', a1, 'donnees', '{"preuve":"scan","photo_id":null}'::jsonb),
    ev || jsonb_build_object('id', gen_random_uuid(), 'type', 'arret_depart', 'arret_id', a2, 'donnees', jsonb_build_object('heure_arrivee_estimee', now()::text)),
    ev || jsonb_build_object('id', gen_random_uuid(), 'type', 'livraison_echec', 'arret_id', a2,
      'donnees', '{"motif":"absent","action_suivante":"nouveau_passage","photo_id":null,"note":null}'::jsonb)));
  assert jsonb_array_length(r -> 'rejetes') = 0, format('scans acceptés : %s', r);
end $$;
reset role;
do $$
begin
  assert (select statut from public.commandes where reference = 'CMD-1') = 'livree', 'livraison : commande livrée';
  assert (select statut from public.colis where code_barres = 'KX-API-1') = 'livre', 'livraison : colis livré';
  assert (select statut from public.commandes where reference = 'CSV-1') = 'en_echec', 'échec : commande en échec';
  assert (select count(*) from public.colis where code_barres in ('CSV-A', 'CSV-B') and statut = 'echec') = 2, 'échec : colis à ramener';
  assert (select resultat from public.scans where code = 'ETRANGER-1') = 'inconnu', 'chargement : code inconnu signalé';
  assert (select count(*) from public.scans where code = 'KX-API-1' and etape = 'chargement' and resultat = 'ok') = 1, 'chargement : colis chargé';
  assert (select count(*) from public.scans where code = 'KX-API-1' and etape = 'livraison' and resultat = 'ok') = 1, 'remise : scan de preuve';
end $$;

-- ---------------------------------------------------------------------------
-- Replanification : la commande suit son nouvel arrêt ; le colis revient au dépôt
-- ---------------------------------------------------------------------------
set role authenticated;
set request.jwt.claim.sub = 'a0000000-0000-4000-8000-00000000eeee';
do $$
declare
  r jsonb;
  v_ancien uuid := (select arret_id from public.commandes where reference = 'CSV-1');
  v_nouveau uuid;
begin
  v_nouveau := public.replanifier_arret(v_ancien, 'a0000000-0000-4000-8000-0000000000f9');
  assert (select arret_id from public.commandes where reference = 'CSV-1') = v_nouveau, 'la commande suit le nouvel arrêt';
  assert (select statut from public.commandes where reference = 'CSV-1') = 'planifiee', 'commande replanifiée';
  r := public.scanner_colis('CSV-A');
  assert r ->> 'etape' = 'retour' and r ->> 'statut' = 'au_depot', format('retour au dépôt : %s', r);
  r := public.historique_commande((select id from public.commandes where reference = 'CSV-1'));
  assert jsonb_array_length(r -> 'tentatives') = 2, format('historique : 2 tentatives : %s', r -> 'tentatives');
  assert jsonb_array_length(r -> 'scans') >= 2, 'historique : chargement et retour';
  r := public.chercher_commandes('csv-b');
  assert jsonb_array_length(r) = 1 and r -> 0 ->> 'reference' = 'CSV-1', format('recherche par code-barres : %s', r);
  -- CMD-1 (livrée) et CMD-2 (annulée) : la recherche montre aussi les commandes annulées.
  assert jsonb_array_length(public.chercher_commandes('Durand')) = 2, 'recherche par destinataire';
end $$;

-- Étanchéité : la société B ne voit ni ne scanne rien de A.
set request.jwt.claim.sub = 'b0000000-0000-4000-8000-00000000eeee';
do $$
declare r jsonb;
begin
  assert (select count(*) from public.commandes) = 0 and (select count(*) from public.colis) = 0 and (select count(*) from public.expediteurs) = 0,
    'manager B : rien de A';
  assert jsonb_array_length(public.chercher_commandes('KX')) = 0, 'manager B : recherche vide';
  r := public.scanner_colis('KX-API-1');
  assert r ->> 'resultat' = 'inconnu', 'manager B : un code de A est inconnu chez B';
end $$;

\echo 'Commandes, colis et scans (API, dépôt, import, chargement, livraison, replanification, recherche) : tous les tests passent.'
