-- Tests de sécurité du schéma (exécutés par supabase/tests/lancer.sh sur PostgreSQL + PostGIS).
-- Chaque ASSERT qui échoue arrête le script avec un message explicite.
\set ON_ERROR_STOP on
\set QUIET on

-- ---------------------------------------------------------------------------
-- Données : deux sociétés étanches A et B
-- ---------------------------------------------------------------------------
insert into public.societes (id, nom) values
  ('a0000000-0000-4000-8000-000000000001', 'Société A'),
  ('b0000000-0000-4000-8000-000000000001', 'Société B');
insert into public.depots (id, societe_id, nom, lat, lon) values
  ('a0000000-0000-4000-8000-0000000000d1', 'a0000000-0000-4000-8000-000000000001', 'Dépôt A', 47.21, -1.55),
  ('b0000000-0000-4000-8000-0000000000d1', 'b0000000-0000-4000-8000-000000000001', 'Dépôt B', 48.85, 2.35);
insert into public.livreurs (id, societe_id, prenom, nom) values
  ('a0000000-0000-4000-8000-0000000000a1', 'a0000000-0000-4000-8000-000000000001', 'Karim', 'A'),
  ('b0000000-0000-4000-8000-0000000000b1', 'b0000000-0000-4000-8000-000000000001', 'Julie', 'B');
insert into auth.users (id) values
  ('a0000000-0000-4000-8000-00000000aaaa'), -- livreur A
  ('a0000000-0000-4000-8000-00000000eeee'), -- manager A
  ('b0000000-0000-4000-8000-00000000bbbb'); -- livreur B
insert into public.profils (id, societe_id, role, livreur_id) values
  ('a0000000-0000-4000-8000-00000000aaaa', 'a0000000-0000-4000-8000-000000000001', 'livreur', 'a0000000-0000-4000-8000-0000000000a1'),
  ('a0000000-0000-4000-8000-00000000eeee', 'a0000000-0000-4000-8000-000000000001', 'manager', null),
  ('b0000000-0000-4000-8000-00000000bbbb', 'b0000000-0000-4000-8000-000000000001', 'livreur', 'b0000000-0000-4000-8000-0000000000b1');
insert into public.clients (id, societe_id, nom, telephone) values
  ('a0000000-0000-4000-8000-0000000000c1', 'a0000000-0000-4000-8000-000000000001', 'Mme Leroy', '+33600000001');
insert into public.tournees (id, societe_id, depot_id, livreur_id, date, statut) values
  ('a0000000-0000-4000-8000-0000000000f1', 'a0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-0000000000d1', 'a0000000-0000-4000-8000-0000000000a1', current_date, 'publiee'),
  ('a0000000-0000-4000-8000-0000000000f2', 'a0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-0000000000d1', 'a0000000-0000-4000-8000-0000000000a1', current_date + 1, 'brouillon'),
  ('b0000000-0000-4000-8000-0000000000f1', 'b0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-0000000000d1', 'b0000000-0000-4000-8000-0000000000b1', current_date, 'publiee');
insert into public.arrets (id, societe_id, tournee_id, ordre, adresse, ville, lat, lon, creneau_debut, creneau_fin, client_id, client_nom) values
  ('a0000000-0000-4000-8000-0000000000e1', 'a0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-0000000000f1', 1, '12 rue Crébillon', 'Nantes', 47.2137, -1.5612, now() - interval '1 hour', now() + interval '2 hours', 'a0000000-0000-4000-8000-0000000000c1', 'Mme Leroy'),
  ('a0000000-0000-4000-8000-0000000000e2', 'a0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-0000000000f1', 2, '28 rue de Strasbourg', 'Nantes', 47.2178, -1.5526, now() - interval '1 hour', now() + interval '2 hours', null, 'M. Martin'),
  ('b0000000-0000-4000-8000-0000000000e1', 'b0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-0000000000f1', 1, '1 rue de Rivoli', 'Paris', 48.8606, 2.3376, now(), now() + interval '3 hours', null, 'M. Dupont');

-- ---------------------------------------------------------------------------
-- Livreur A
-- ---------------------------------------------------------------------------
set role authenticated;
set request.jwt.claim.sub = 'a0000000-0000-4000-8000-00000000aaaa';

do $$
declare r jsonb;
begin
  assert (select count(*) from public.tournees) = 1, 'livreur A : ne voit que sa tournée publiée (pas le brouillon, pas la société B)';
  assert (select count(*) from public.arrets) = 2, 'livreur A : ne voit que les arrêts de sa tournée';
  assert (select count(*) from public.clients) = 0, 'livreur A : aucun accès aux clients (téléphones)';
  assert (select count(*) from public.livreurs) = 1, 'livreur A : ne voit que sa propre fiche';
  assert (select count(*) from public.depots) = 1, 'livreur A : dépôts de sa société seulement';

  r := public.inserer_evenements(jsonb_build_array(
    jsonb_build_object('id', 'a1000000-0000-4000-8000-000000000001', 'type', 'journee_debut', 'livreur_id', 'a0000000-0000-4000-8000-0000000000a1',
      'tournee_id', 'a0000000-0000-4000-8000-0000000000f1', 'arret_id', null, 'horodatage_appareil', now()::text, 'position', null, 'donnees', '{"vehicule_id":"x"}'::jsonb),
    jsonb_build_object('id', 'a1000000-0000-4000-8000-000000000002', 'type', 'position', 'livreur_id', 'a0000000-0000-4000-8000-0000000000a1',
      'tournee_id', 'a0000000-0000-4000-8000-0000000000f1', 'horodatage_appareil', now()::text,
      'position', '{"lat":47.215,"lon":-1.556,"precision_m":8}'::jsonb, 'donnees', '{}'::jsonb),
    jsonb_build_object('id', 'a1000000-0000-4000-8000-000000000003', 'type', 'arret_depart', 'livreur_id', 'a0000000-0000-4000-8000-0000000000a1',
      'tournee_id', 'a0000000-0000-4000-8000-0000000000f1', 'arret_id', 'a0000000-0000-4000-8000-0000000000e1', 'horodatage_appareil', now()::text,
      'position', '{"lat":47.215,"lon":-1.556,"precision_m":8}'::jsonb, 'donnees', jsonb_build_object('heure_arrivee_estimee', (now() + interval '10 minutes')::text)),
    jsonb_build_object('id', 'a1000000-0000-4000-8000-000000000004', 'type', 'livraison_ok', 'livreur_id', 'a0000000-0000-4000-8000-0000000000a1',
      'tournee_id', 'a0000000-0000-4000-8000-0000000000f1', 'arret_id', 'a0000000-0000-4000-8000-0000000000e1', 'horodatage_appareil', now()::text,
      'position', '{"lat":47.2137,"lon":-1.5612,"precision_m":6}'::jsonb, 'donnees', '{"preuve":"photo","photo_id":"a1000000-0000-4000-8000-0000000000aa"}'::jsonb),
    -- rejets attendus :
    jsonb_build_object('id', 'a1000000-0000-4000-8000-000000000005', 'type', 'position', 'livreur_id', 'b0000000-0000-4000-8000-0000000000b1',
      'horodatage_appareil', now()::text, 'position', '{"lat":48.8,"lon":2.3,"precision_m":8}'::jsonb, 'donnees', '{}'::jsonb),
    jsonb_build_object('id', 'a1000000-0000-4000-8000-000000000006', 'type', 'client_reponse', 'livreur_id', 'a0000000-0000-4000-8000-0000000000a1',
      'arret_id', 'a0000000-0000-4000-8000-0000000000e1', 'horodatage_appareil', now()::text, 'donnees', '{"reponse":"present"}'::jsonb),
    jsonb_build_object('id', 'a1000000-0000-4000-8000-000000000007', 'type', 'signalement', 'livreur_id', 'a0000000-0000-4000-8000-0000000000a1',
      'horodatage_appareil', now()::text, 'donnees', '{"categorie":"bouchon","contexte":{"vitesse_kmh":54}}'::jsonb),
    jsonb_build_object('id', 'a1000000-0000-4000-8000-000000000008', 'type', 'pause', 'livreur_id', 'a0000000-0000-4000-8000-0000000000a1',
      'horodatage_appareil', now()::text, 'position', '{"lat":47.2,"lon":-1.5,"precision_m":8}'::jsonb, 'donnees', '{}'::jsonb)
  ));
  assert jsonb_array_length(r -> 'acceptes') = 4, format('4 événements acceptés attendus : %s', r);
  assert jsonb_array_length(r -> 'rejetes') = 4, format('4 rejets attendus (autre livreur, type serveur, vitesse, position en pause) : %s', r);

  -- Idempotence : renvoyer le même lot après une coupure ne crée pas de doublon.
  r := public.inserer_evenements(jsonb_build_array(
    jsonb_build_object('id', 'a1000000-0000-4000-8000-000000000004', 'type', 'livraison_ok', 'livreur_id', 'a0000000-0000-4000-8000-0000000000a1',
      'tournee_id', 'a0000000-0000-4000-8000-0000000000f1', 'arret_id', 'a0000000-0000-4000-8000-0000000000e1', 'horodatage_appareil', now()::text,
      'position', null, 'donnees', '{"preuve":"photo","photo_id":"a1000000-0000-4000-8000-0000000000aa"}'::jsonb)));
  assert jsonb_array_length(r -> 'acceptes') = 1, 'renvoi : accepté (déjà connu)';

  -- Le livreur ne relit pas son propre journal brut, seulement les messages du serveur.
  assert (select count(*) from public.evenements) = 0, 'livreur : aucune lecture de son journal brut';
  assert (select count(*) from public.positions_live) = 0, 'livreur : pas d''accès à l''écran Live';

  -- Journal en ajout seul.
  update public.evenements set donnees = '{}' where id = 'a1000000-0000-4000-8000-000000000004';
  delete from public.evenements where id = 'a1000000-0000-4000-8000-000000000004';

  -- Fonctions de service interdites au livreur.
  begin
    perform public.purger_donnees();
    assert false, 'un livreur ne doit pas pouvoir lancer la purge';
  exception when insufficient_privilege then
    null;
  end;
  begin
    perform public.creer_code_activation('a0000000-0000-4000-8000-0000000000a1');
    assert false, 'un livreur ne doit pas pouvoir créer de code d''activation';
  exception when raise_exception then
    null;
  end;
end $$;

reset role;
do $$
begin
  assert (select count(*) from public.evenements) = 4, 'exactement 4 événements stockés (pas de doublon, rien modifié ni supprimé)';
  assert (select donnees ->> 'preuve' from public.evenements where id = 'a1000000-0000-4000-8000-000000000004') = 'photo', 'événement non modifié';
  assert (select societe_id from public.evenements where id = 'a1000000-0000-4000-8000-000000000002') = 'a0000000-0000-4000-8000-000000000001', 'société déduite du profil, jamais du téléphone';
  assert (select statut from public.arrets where id = 'a0000000-0000-4000-8000-0000000000e1') = 'livre', 'projection : arrêt livré';
  assert (select statut from public.tournees where id = 'a0000000-0000-4000-8000-0000000000f1') = 'en_cours', 'projection : tournée en cours';
  assert (select count(*) from public.positions_live) = 1, 'projection : dernière position connue';
end $$;

-- ---------------------------------------------------------------------------
-- Manager A
-- ---------------------------------------------------------------------------
set role authenticated;
set request.jwt.claim.sub = 'a0000000-0000-4000-8000-00000000eeee';
do $$
declare n integer;
begin
  assert (select count(*) from public.tournees) = 2, 'manager A : toutes les tournées de A (brouillon compris), aucune de B';
  assert (select count(*) from public.arrets where societe_id <> 'a0000000-0000-4000-8000-000000000001') = 0, 'manager A : aucun arrêt de B';
  assert (select count(*) from public.clients) = 1, 'manager A : ses clients';
  assert (select count(*) from public.positions_live) = 1, 'manager A : position en direct du livreur';
  assert (select count(*) from public.evenements where type = 'position') = 0, 'manager A : trace brute non lisible directement';
  assert (select count(*) from public.evenements) = 3, 'manager A : événements métier de sa société';
  assert (select count(*) from public.journal_acces) = 0, 'manager : pas d''accès au journal des accès (admin seulement)';

  select count(*) into n from public.trajet_livreur('a0000000-0000-4000-8000-0000000000a1', current_date);
  assert n = 1, 'trajet du jour via la fonction journalisée';
  begin
    perform public.trajet_livreur('b0000000-0000-4000-8000-0000000000b1', current_date);
    assert false, 'trajet d''un livreur d''une autre société : doit être refusé';
  exception when raise_exception then
    null;
  end;

  assert (select livres from public.v_indicateurs_tournee where tournee_id = 'a0000000-0000-4000-8000-0000000000f1') = 1, 'indicateur : 1 livré';
  assert (select reussite_premier_passage_pct from public.v_indicateurs_tournee where tournee_id = 'a0000000-0000-4000-8000-0000000000f1') = 50.0, 'indicateur : 50 % au premier passage';
  assert (select ponctualite_pct from public.v_indicateurs_tournee where tournee_id = 'a0000000-0000-4000-8000-0000000000f1') = 100.0, 'indicateur : ponctualité 100 %';
  assert (select count(*) from public.v_indicateurs_tournee where societe_id <> 'a0000000-0000-4000-8000-000000000001') = 0, 'indicateurs : étanchéité';

  -- Code d'activation : format XXXXX-XXXXX, seule l'empreinte est stockée.
  assert public.creer_code_activation('a0000000-0000-4000-8000-0000000000a1') ~ '^[0-9A-F]{5}-[0-9A-F]{5}$', 'code d''activation au bon format';
  begin
    perform public.creer_code_activation('b0000000-0000-4000-8000-0000000000b1');
    assert false, 'code pour un livreur d''une autre société : refusé';
  exception when raise_exception then
    null;
  end;
end $$;

reset role;
do $$
begin
  assert (select count(*) from public.codes_activation) = 1, 'un code actif';
  assert (select empreinte ~ '^[0-9a-f]{64}$' from public.codes_activation limit 1), 'seule l''empreinte SHA-256 est stockée';
  assert public.prendre_bail('orchestrateur', interval '50 seconds'), 'bail pris';
  assert public.prendre_bail('orchestrateur', interval '50 seconds') is null, 'bail déjà pris : refusé';
end $$;
set role authenticated;
set request.jwt.claim.sub = 'a0000000-0000-4000-8000-00000000eeee';

-- ---------------------------------------------------------------------------
-- Livreur B : rien de la société A
-- ---------------------------------------------------------------------------
set request.jwt.claim.sub = 'b0000000-0000-4000-8000-00000000bbbb';
do $$
begin
  assert (select count(*) from public.tournees) = 1, 'livreur B : sa tournée seulement';
  assert (select count(*) from public.arrets where societe_id = 'a0000000-0000-4000-8000-000000000001') = 0, 'livreur B : aucun arrêt de A';
  assert (select count(*) from public.societes) = 1, 'livreur B : sa société seulement';
end $$;

-- Anonyme : rien du tout.
reset role;
set role anon;
set request.jwt.claim.sub = '';
do $$
begin
  assert (select count(*) from public.tournees) = 0, 'anonyme : aucune tournée';
  assert (select count(*) from public.societes) = 0, 'anonyme : aucune société';
end $$;

-- ---------------------------------------------------------------------------
-- Pause : le marqueur disparaît ; purge CNIL
-- ---------------------------------------------------------------------------
reset role;
insert into public.evenements (id, societe_id, type, livreur_id, tournee_id, horodatage_appareil, donnees)
values ('a1000000-0000-4000-8000-000000000010', 'a0000000-0000-4000-8000-000000000001', 'pause', 'a0000000-0000-4000-8000-0000000000a1', 'a0000000-0000-4000-8000-0000000000f1', now(), '{}');
insert into public.evenements (id, societe_id, type, livreur_id, horodatage_appareil, lat, lon, donnees) values
  ('a1000000-0000-4000-8000-000000000011', 'a0000000-0000-4000-8000-000000000001', 'position', 'a0000000-0000-4000-8000-0000000000a1', now() - interval '70 days', 47.2, -1.5, '{}'),
  ('a1000000-0000-4000-8000-000000000012', 'a0000000-0000-4000-8000-000000000001', 'position', 'a0000000-0000-4000-8000-0000000000a1', now() - interval '30 days', 47.2, -1.5, '{}');
-- Position prise AVANT la pause mais reçue APRÈS (file hors réseau) : ne doit pas réapparaître.
insert into public.evenements (id, societe_id, type, livreur_id, horodatage_appareil, lat, lon, donnees)
values ('a1000000-0000-4000-8000-000000000013', 'a0000000-0000-4000-8000-000000000001', 'position', 'a0000000-0000-4000-8000-0000000000a1', now() - interval '1 minute', 47.21, -1.55, '{}');
do $$
declare r jsonb;
begin
  assert (select count(*) from public.positions_live) = 0, 'pause : plus de position en direct, même si une position ancienne arrive en retard';
  r := public.purger_donnees();
  assert (r ->> 'positions')::int = 1, format('purge : seule la position de plus de 2 mois est effacée (%s)', r);
  assert not exists (select 1 from public.evenements where id = 'a1000000-0000-4000-8000-000000000011'), 'purge : position de 70 jours effacée';
  assert exists (select 1 from public.evenements where id = 'a1000000-0000-4000-8000-000000000012'), 'purge : position de 30 jours conservée';
  assert exists (select 1 from public.evenements where id = 'a1000000-0000-4000-8000-000000000004'), 'purge : les livraisons ne sont pas touchées';
end $$;

-- Garde-fous directement dans la table (même pour le service) :
do $$
begin
  begin
    insert into public.evenements (id, societe_id, type, livreur_id, horodatage_appareil, donnees)
    values (gen_random_uuid(), 'a0000000-0000-4000-8000-000000000001', 'incident', 'a0000000-0000-4000-8000-0000000000a1', now(), '{"type":"panne","speed":12}');
    assert false, 'une clé « speed » doit être refusée par la table';
  exception when check_violation then
    null;
  end;
  begin
    insert into public.evenements (id, societe_id, type, livreur_id, horodatage_appareil, lat, lon, donnees)
    values (gen_random_uuid(), 'a0000000-0000-4000-8000-000000000001', 'journee_fin', 'a0000000-0000-4000-8000-0000000000a1', now(), 47.2, -1.5, '{}');
    assert false, 'une position sur journee_fin doit être refusée par la table';
  exception when check_violation then
    null;
  end;
end $$;

\echo 'RLS et garde-fous : tous les tests passent.'
