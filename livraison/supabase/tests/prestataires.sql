-- Tests du mode prestataire (après rls.sql, phase2.sql et manager.sql, sur les mêmes données).
\set ON_ERROR_STOP on
\set QUIET on

reset role;
insert into public.livreurs (id, societe_id, prenom, nom, statut_emploi) values
  ('a0000000-0000-4000-8000-0000000000a5', 'a0000000-0000-4000-8000-000000000001', 'Sam', 'Prestataire', 'independant');
insert into auth.users (id) values ('a0000000-0000-4000-8000-00000000aa05');
insert into public.profils (id, societe_id, role, livreur_id) values
  ('a0000000-0000-4000-8000-00000000aa05', 'a0000000-0000-4000-8000-000000000001', 'livreur', 'a0000000-0000-4000-8000-0000000000a5');
insert into public.tournees (id, societe_id, depot_id, livreur_id, date, statut) values
  ('a0000000-0000-4000-8000-0000000000fb', 'a0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-0000000000d1',
   'a0000000-0000-4000-8000-0000000000a5', current_date, 'publiee');
insert into public.arrets (id, societe_id, tournee_id, ordre, adresse, ville, lat, lon, creneau_debut, creneau_fin, client_nom) values
  ('a0000000-0000-4000-8000-0000000000e9', 'a0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-0000000000fb', 1,
   '3 rue Mercœur', 'Nantes', 47.2196, -1.5602, now(), now() + interval '3 hours', 'Pharmacie Mercœur');

-- Positions : refusées hors trajet, acceptées en route vers un client.
set role authenticated;
set request.jwt.claim.sub = 'a0000000-0000-4000-8000-00000000aa05';
do $$
declare r jsonb;
  pos jsonb := '{"lat":47.215,"lon":-1.556,"precision_m":8}'::jsonb;
  t text := 'a0000000-0000-4000-8000-0000000000fb';
  l text := 'a0000000-0000-4000-8000-0000000000a5';
begin
  r := public.inserer_evenements(jsonb_build_array(
    jsonb_build_object('id', 'a5000000-0000-4000-8000-000000000001', 'type', 'journee_debut', 'livreur_id', l, 'tournee_id', t,
      'horodatage_appareil', now()::text, 'position', null, 'donnees', '{"vehicule_id":"x"}'::jsonb),
    jsonb_build_object('id', 'a5000000-0000-4000-8000-000000000002', 'type', 'position', 'livreur_id', l, 'tournee_id', t,
      'horodatage_appareil', now()::text, 'position', pos, 'donnees', '{}'::jsonb)));
  assert jsonb_array_length(r -> 'acceptes') = 1 and jsonb_array_length(r -> 'rejetes') = 1,
    format('prestataire : position refusée tant qu''il ne roule pas vers un client : %s', r);

  r := public.inserer_evenements(jsonb_build_array(
    jsonb_build_object('id', 'a5000000-0000-4000-8000-000000000003', 'type', 'arret_depart', 'livreur_id', l, 'tournee_id', t,
      'arret_id', 'a0000000-0000-4000-8000-0000000000e9', 'horodatage_appareil', now()::text, 'position', null,
      'donnees', jsonb_build_object('heure_arrivee_estimee', (now() + interval '10 minutes')::text)),
    jsonb_build_object('id', 'a5000000-0000-4000-8000-000000000004', 'type', 'position', 'livreur_id', l, 'tournee_id', t,
      'horodatage_appareil', now()::text, 'position', pos, 'donnees', '{}'::jsonb)));
  assert jsonb_array_length(r -> 'acceptes') = 2, format('prestataire : position acceptée en route vers un client : %s', r);
end $$;

reset role;
do $$
begin
  assert (select count(*) from public.positions_live where livreur_id = 'a0000000-0000-4000-8000-0000000000a5') = 1,
    'le serveur garde la position du trajet (heure d''arrivée annoncée au client)';
end $$;

-- Le manager ne voit ni la position ni le trajet du prestataire ; il voit ceux d'un salarié.
insert into public.positions_live (livreur_id, societe_id, tournee_id, lat, lon, horodatage)
values ('a0000000-0000-4000-8000-0000000000a1', 'a0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-0000000000f1', 47.21, -1.55, now())
on conflict (livreur_id) do update set horodatage = excluded.horodatage;
set role authenticated;
set request.jwt.claim.sub = 'a0000000-0000-4000-8000-00000000eeee';
do $$
begin
  assert (select count(*) from public.positions_live where livreur_id = 'a0000000-0000-4000-8000-0000000000a5') = 0,
    'manager : pas de marqueur Live pour un prestataire';
  assert (select count(*) from public.positions_live where livreur_id = 'a0000000-0000-4000-8000-0000000000a1') = 1,
    'manager : marqueur Live d''un salarié toujours visible';
  begin
    perform public.trajet_livreur('a0000000-0000-4000-8000-0000000000a5', current_date);
    assert false, 'manager : trajet d''un prestataire refusé';
  exception when raise_exception then null;
  end;
  perform public.trajet_livreur('a0000000-0000-4000-8000-0000000000a1', current_date);
  -- L'avancement de la prestation reste visible : l'arrêt est « en route ».
  assert (select statut from public.arrets where id = 'a0000000-0000-4000-8000-0000000000e9') = 'en_route', 'manager : avancement visible';
end $$;

-- Purge : positions d'un prestataire effacées après 1 jour, celles d'un salarié gardées 2 mois.
reset role;
insert into public.evenements (id, societe_id, type, livreur_id, tournee_id, horodatage_appareil, lat, lon)
values
  ('a5000000-0000-4000-8000-000000000010', 'a0000000-0000-4000-8000-000000000001', 'position', 'a0000000-0000-4000-8000-0000000000a5',
   'a0000000-0000-4000-8000-0000000000fb', now() - interval '2 days', 47.2, -1.55),
  ('a5000000-0000-4000-8000-000000000011', 'a0000000-0000-4000-8000-000000000001', 'position', 'a0000000-0000-4000-8000-0000000000a1',
   'a0000000-0000-4000-8000-0000000000f1', now() - interval '2 days', 47.2, -1.55);
select public.purger_donnees() is not null as purge_ok \gset
do $$
begin
  assert not exists (select 1 from public.evenements where id = 'a5000000-0000-4000-8000-000000000010'), 'prestataire : position de 2 jours effacée';
  assert exists (select 1 from public.evenements where id = 'a5000000-0000-4000-8000-000000000011'), 'salarié : position de 2 jours conservée';
  assert exists (select 1 from public.evenements where id = 'a5000000-0000-4000-8000-000000000004'), 'prestataire : position du jour conservée';
end $$;

\echo 'Mode prestataire (positions limitées au trajet, ni marqueur ni trajet, purge à 1 jour) : tous les tests passent.'
