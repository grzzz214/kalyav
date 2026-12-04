-- Tests de la phase 2 (après rls.sql, sur les mêmes données).
\set ON_ERROR_STOP on
\set QUIET on

reset role;
insert into auth.users (id) values ('a0000000-0000-4000-8000-00000000ad01');
insert into public.profils (id, societe_id, role) values ('a0000000-0000-4000-8000-00000000ad01', 'a0000000-0000-4000-8000-000000000001', 'admin');

-- ---------------------------------------------------------------------------
-- Ordre libre : mise en attente + filet de sécurité « un seul arrêt actif »
-- ---------------------------------------------------------------------------
set role authenticated;
set request.jwt.claim.sub = 'a0000000-0000-4000-8000-00000000aaaa';
do $$
declare r jsonb;
begin
  r := public.inserer_evenements(jsonb_build_array(
    jsonb_build_object('id', 'a2000000-0000-4000-8000-000000000001', 'type', 'reprise', 'livreur_id', 'a0000000-0000-4000-8000-0000000000a1',
      'tournee_id', 'a0000000-0000-4000-8000-0000000000f1', 'horodatage_appareil', now()::text, 'donnees', '{}'::jsonb),
    jsonb_build_object('id', 'a2000000-0000-4000-8000-000000000002', 'type', 'arret_depart', 'livreur_id', 'a0000000-0000-4000-8000-0000000000a1',
      'tournee_id', 'a0000000-0000-4000-8000-0000000000f1', 'arret_id', 'a0000000-0000-4000-8000-0000000000e2', 'horodatage_appareil', now()::text,
      'donnees', jsonb_build_object('heure_arrivee_estimee', (now() + interval '10 minutes')::text))
  ));
  assert jsonb_array_length(r -> 'acceptes') = 2, format('départ vers l''arrêt 2 : %s', r);
end $$;
reset role;
do $$ begin
  assert (select statut from public.arrets where id = 'a0000000-0000-4000-8000-0000000000e2') = 'en_route', 'arrêt 2 en route';
end $$;

-- Un arrêt urgent ajouté au même tournée, puis le livreur change d'ordre.
insert into public.arrets (id, societe_id, tournee_id, ordre, adresse, ville, lat, lon, creneau_debut, creneau_fin, client_nom)
values ('a0000000-0000-4000-8000-0000000000e3', 'a0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-0000000000f1', 3,
        '3 rue Mercœur', 'Nantes', 47.2196, -1.5602, now(), now() + interval '2 hours', 'Pharmacie');
set role authenticated;
set request.jwt.claim.sub = 'a0000000-0000-4000-8000-00000000aaaa';
do $$
declare r jsonb;
begin
  r := public.inserer_evenements(jsonb_build_array(
    jsonb_build_object('id', 'a2000000-0000-4000-8000-000000000003', 'type', 'arret_mis_en_attente', 'livreur_id', 'a0000000-0000-4000-8000-0000000000a1',
      'tournee_id', 'a0000000-0000-4000-8000-0000000000f1', 'arret_id', 'a0000000-0000-4000-8000-0000000000e2', 'horodatage_appareil', now()::text,
      'donnees', '{"raison":"changement_ordre"}'::jsonb),
    jsonb_build_object('id', 'a2000000-0000-4000-8000-000000000004', 'type', 'arret_depart', 'livreur_id', 'a0000000-0000-4000-8000-0000000000a1',
      'tournee_id', 'a0000000-0000-4000-8000-0000000000f1', 'arret_id', 'a0000000-0000-4000-8000-0000000000e3', 'horodatage_appareil', now()::text,
      'donnees', jsonb_build_object('heure_arrivee_estimee', (now() + interval '5 minutes')::text)),
    -- un livreur ne peut pas émettre une modification de tournée (réservé au serveur)
    jsonb_build_object('id', 'a2000000-0000-4000-8000-000000000005', 'type', 'tournee_modifiee', 'livreur_id', 'a0000000-0000-4000-8000-0000000000a1',
      'tournee_id', 'a0000000-0000-4000-8000-0000000000f1', 'horodatage_appareil', now()::text, 'donnees', '{"ajoutes":[],"retires":[],"modifies":[]}'::jsonb)
  ));
  assert jsonb_array_length(r -> 'acceptes') = 2, format('mise en attente + nouveau départ acceptés : %s', r);
  assert (r -> 'rejetes' -> 0 ->> 'id') = 'a2000000-0000-4000-8000-000000000005', 'tournee_modifiee refusée au livreur';
end $$;
reset role;
do $$ begin
  assert (select statut from public.arrets where id = 'a0000000-0000-4000-8000-0000000000e2') = 'a_faire', 'arrêt 2 remis à faire';
  assert (select statut from public.arrets where id = 'a0000000-0000-4000-8000-0000000000e3') = 'en_route', 'arrêt 3 en route';
end $$;

-- Filet de sécurité : un départ sans mise en attente préalable remet quand même l'autre arrêt « à faire ».
set role authenticated;
set request.jwt.claim.sub = 'a0000000-0000-4000-8000-00000000aaaa';
select public.inserer_evenements(jsonb_build_array(
  jsonb_build_object('id', 'a2000000-0000-4000-8000-000000000006', 'type', 'arret_depart', 'livreur_id', 'a0000000-0000-4000-8000-0000000000a1',
    'tournee_id', 'a0000000-0000-4000-8000-0000000000f1', 'arret_id', 'a0000000-0000-4000-8000-0000000000e2', 'horodatage_appareil', now()::text,
    'donnees', jsonb_build_object('heure_arrivee_estimee', (now() + interval '5 minutes')::text)))) \gset
reset role;
do $$ begin
  assert (select count(*) from public.arrets where tournee_id = 'a0000000-0000-4000-8000-0000000000f1' and statut in ('en_route', 'sur_place')) = 1,
    'un seul arrêt actif par tournée';
  assert (select statut from public.arrets where id = 'a0000000-0000-4000-8000-0000000000e3') = 'a_faire', 'arrêt 3 remis à faire par le filet de sécurité';
end $$;

-- Le serveur publie une modification : le livreur la lit.
insert into public.evenements (id, societe_id, type, livreur_id, tournee_id, horodatage_appareil, donnees)
values ('a2000000-0000-4000-8000-000000000007', 'a0000000-0000-4000-8000-000000000001', 'tournee_modifiee', 'a0000000-0000-4000-8000-0000000000a1',
        'a0000000-0000-4000-8000-0000000000f1', now(), '{"ajoutes":["x"],"retires":[],"modifies":[]}');
set role authenticated;
set request.jwt.claim.sub = 'a0000000-0000-4000-8000-00000000aaaa';
do $$ begin
  assert (select count(*) from public.evenements where type = 'tournee_modifiee') = 1, 'le livreur lit la modification de sa tournée';
end $$;
set request.jwt.claim.sub = 'b0000000-0000-4000-8000-00000000bbbb';
do $$ begin
  assert (select count(*) from public.evenements where type = 'tournee_modifiee') = 0, 'un autre livreur ne la voit pas';
end $$;

-- ---------------------------------------------------------------------------
-- Télécom au choix de la société : admin seulement, secrets jamais relus
-- ---------------------------------------------------------------------------
set request.jwt.claim.sub = 'a0000000-0000-4000-8000-00000000aaaa';
do $$ begin
  begin
    perform public.definir_telephonie('twilio', 'Kalyav', '+33162000000', jsonb_build_object('account_sid', 'AC' || repeat('0123456789abcdef', 2), 'auth_token', 'secret-secret-secret'));
    assert false, 'un livreur ne règle pas le télécom';
  exception when raise_exception then null;
  end;
  assert (select count(*) from public.telephonie_societes) = 0, 'livreur : table télécom illisible';
end $$;

set request.jwt.claim.sub = 'a0000000-0000-4000-8000-00000000eeee';
do $$ begin
  begin
    perform public.telephonie_configuration();
    assert false, 'un manager (non admin) ne lit pas la configuration télécom';
  exception when raise_exception then null;
  end;
end $$;

set request.jwt.claim.sub = 'a0000000-0000-4000-8000-00000000ad01';
do $$
declare c record;
begin
  select * into c from public.telephonie_configuration();
  assert c.fournisseur = 'journal' and not c.identifiants_definis, 'par défaut : journal, rien d''envoyé';
  begin
    perform public.definir_telephonie('twilio', 'Kalyav', '+33162000000', '{"account_sid":"AC123","auth_token":"court"}');
    assert false, 'identifiants Twilio invalides refusés';
  exception when raise_exception then null;
  end;
  perform public.definir_telephonie('twilio', 'Kalyav', '+33162000000', jsonb_build_object('account_sid', 'AC' || repeat('0123456789abcdef', 2), 'auth_token', 'secret-secret-secret'));
  -- changer de numéro sans ressaisir les secrets
  perform public.definir_telephonie('twilio', 'KalyavExp', '+33162000001', null);
  select * into c from public.telephonie_configuration();
  assert c.fournisseur = 'twilio' and c.identifiants_definis and c.numero_appel = '+33162000001', format('configuration relue sans secret : %s', row_to_json(c));
  assert (select count(*) from public.telephonie_societes) = 0, 'même l''admin ne lit pas la table (donc pas les secrets)';
end $$;
reset role;
do $$ begin
  assert (select identifiants ->> 'auth_token' from public.telephonie_societes) = 'secret-secret-secret', 'secret conservé pour le serveur';
  assert (select count(*) from public.journal_acces where objet = 'telephonie') = 2, 'chaque changement télécom est journalisé';
end $$;

\echo 'Phase 2 (ordre libre, télécom par société) : tous les tests passent.'
