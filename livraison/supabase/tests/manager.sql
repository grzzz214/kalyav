-- Tests du MVP manager (après rls.sql et phase2.sql, sur les mêmes données).
\set ON_ERROR_STOP on
\set QUIET on

reset role;
insert into public.livreurs (id, societe_id, prenom, nom) values
  ('a0000000-0000-4000-8000-0000000000a2', 'a0000000-0000-4000-8000-000000000001', 'Inès', 'A');
insert into auth.users (id) values ('a0000000-0000-4000-8000-00000000aa02');
insert into public.profils (id, societe_id, role, livreur_id) values
  ('a0000000-0000-4000-8000-00000000aa02', 'a0000000-0000-4000-8000-000000000001', 'livreur', 'a0000000-0000-4000-8000-0000000000a2');
insert into public.vehicules (id, societe_id, nom, immatriculation, hauteur_m, ptac_kg, longueur_m) values
  ('a0000000-0000-4000-8000-0000000000c9', 'a0000000-0000-4000-8000-000000000001', 'Utilitaire', 'GH-123-JK', 2.5, 3500, 5.9);

-- ---------------------------------------------------------------------------
-- Préparation : import → affectation → publication
-- ---------------------------------------------------------------------------
set role authenticated;
set request.jwt.claim.sub = 'a0000000-0000-4000-8000-00000000eeee';
select public.importer_tournee(jsonb_build_object(
  'depot_id', 'a0000000-0000-4000-8000-0000000000d1', 'date', current_date, 'nom', 'Nantes Est', 'heure_debut_prevue', now(),
  'arrets', jsonb_build_array(
    jsonb_build_object('ordre', 1, 'adresse', '12 rue Crébillon', 'ville', 'Nantes', 'lat', 47.2139, 'lon', -1.5603,
      'creneau_debut', now(), 'creneau_fin', now() + interval '3 hours', 'client_nom', 'Mme Leroy', 'telephone', '+33639980001',
      'attributs', jsonb_build_array('digicode'), 'acces', '{"digicode":"4B12"}'::jsonb, 'heure_prevue', now() + interval '20 minutes'),
    jsonb_build_object('ordre', 2, 'adresse', '28 rue de Strasbourg', 'ville', 'Nantes', 'lat', 47.2178, 'lon', -1.5526,
      'creneau_debut', now(), 'creneau_fin', now() + interval '3 hours', 'client_nom', 'M. Martin', 'telephone', '+33639980002')
  ))) as tournee_importee \gset
do $$
begin
  assert (select statut from public.tournees where id = (select id from public.tournees where nom = 'Nantes Est')) = 'brouillon', 'importée en brouillon';
  assert (select count(*) from public.arrets a join public.tournees t on t.id = a.tournee_id where t.nom = 'Nantes Est') = 2, '2 arrêts importés';
  assert (select count(*) from public.clients where telephone = '+33639980001') = 1, 'client créé avec son téléphone';
end $$;

-- Publier sans affectation : refusé.
do $$
begin
  begin
    perform public.publier_tournee((select id from public.tournees where nom = 'Nantes Est'));
    assert false, 'publication sans livreur ni véhicule refusée';
  exception when raise_exception then null;
  end;
  perform public.affecter_tournee((select id from public.tournees where nom = 'Nantes Est'), 'a0000000-0000-4000-8000-0000000000a2', 'a0000000-0000-4000-8000-0000000000c9');
  perform public.publier_tournee((select id from public.tournees where nom = 'Nantes Est'));
  assert (select statut from public.tournees where nom = 'Nantes Est') = 'publiee', 'publiée';
  begin
    perform public.affecter_tournee((select id from public.tournees where nom = 'Nantes Est'), 'a0000000-0000-4000-8000-0000000000a1', 'a0000000-0000-4000-8000-0000000000c9');
    assert false, 'une tournée publiée ne se réaffecte plus en bloc';
  exception when raise_exception then null;
  end;
end $$;

-- La livreuse voit sa tournée publiée et ses arrêts, jamais les téléphones.
set request.jwt.claim.sub = 'a0000000-0000-4000-8000-00000000aa02';
do $$
begin
  assert (select count(*) from public.tournees where nom = 'Nantes Est') = 1, 'tournée publiée visible par sa livreuse';
  assert (select count(*) from public.arrets) = 2, 'ses 2 arrêts';
  assert (select count(*) from public.clients) = 0, 'aucun téléphone client';
  begin
    perform public.importer_tournee('{}'::jsonb);
    assert false, 'une livreuse ne prépare pas de tournée';
  exception when raise_exception then null;
  end;
end $$;

-- ---------------------------------------------------------------------------
-- Réaffectation : les deux livreurs sont prévenus
-- ---------------------------------------------------------------------------
set request.jwt.claim.sub = 'a0000000-0000-4000-8000-00000000eeee';
do $$
declare v_arret uuid := (select a.id from public.arrets a join public.tournees t on t.id = a.tournee_id where t.nom = 'Nantes Est' and a.ordre = 2);
begin
  perform public.reaffecter_arret(v_arret, 'a0000000-0000-4000-8000-0000000000f1');
  assert (select tournee_id from public.arrets where id = v_arret) = 'a0000000-0000-4000-8000-0000000000f1', 'arrêt déplacé';
  assert (select ordre from public.arrets where id = v_arret) = 4, 'placé en fin de tournée cible';
  begin
    perform public.reaffecter_arret('a0000000-0000-4000-8000-0000000000e1', (select id from public.tournees where nom = 'Nantes Est'));
    assert false, 'un arrêt déjà livré ne se réaffecte pas';
  exception when raise_exception then null;
  end;
end $$;
reset role;
do $$
declare v_arret text := (select a.id::text from public.arrets a where a.adresse = '28 rue de Strasbourg' and a.ordre = 4);
begin
  assert (select count(*) from public.evenements where type = 'tournee_modifiee' and livreur_id = 'a0000000-0000-4000-8000-0000000000a2'
          and donnees -> 'retires' ? v_arret) = 1, 'la livreuse d''origine est prévenue du retrait';
  assert (select count(*) from public.evenements where type = 'tournee_modifiee' and livreur_id = 'a0000000-0000-4000-8000-0000000000a1'
          and donnees -> 'ajoutes' ? v_arret) = 1, 'le livreur cible est prévenu de l''ajout';
end $$;

-- ---------------------------------------------------------------------------
-- À replanifier : un échec repart dans une tournée, l'original reste dans l'historique
-- ---------------------------------------------------------------------------
reset role;
update public.arrets set statut = 'echec', motif_echec = 'absent', creneau_debut = '2026-12-04 09:00+01', creneau_fin = '2026-12-04 12:00+01'
where id = 'a0000000-0000-4000-8000-0000000000e3';
insert into public.tournees (id, societe_id, depot_id, livreur_id, date, statut) values
  ('a0000000-0000-4000-8000-0000000000f9', 'a0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-0000000000d1',
   'a0000000-0000-4000-8000-0000000000a1', '2026-12-05', 'brouillon');
set role authenticated;
set request.jwt.claim.sub = 'a0000000-0000-4000-8000-00000000eeee';
do $$
declare v_nouveau uuid;
begin
  assert (select count(*) from public.v_a_replanifier where id = 'a0000000-0000-4000-8000-0000000000e3') = 1, 'l''échec est dans la file À replanifier';
  v_nouveau := public.replanifier_arret('a0000000-0000-4000-8000-0000000000e3', 'a0000000-0000-4000-8000-0000000000f9');
  assert (select statut from public.arrets where id = v_nouveau) = 'a_faire', 'nouveau passage à faire';
  assert (select creneau_debut from public.arrets where id = v_nouveau) = '2026-12-05 09:00+01'::timestamptz, 'même créneau local, le lendemain';
  assert (select replanifie_depuis from public.arrets where id = v_nouveau) = 'a0000000-0000-4000-8000-0000000000e3', 'lien vers l''original';
  assert (select statut from public.arrets where id = 'a0000000-0000-4000-8000-0000000000e3') = 'echec', 'l''original reste un échec (historique, indicateurs)';
  assert (select count(*) from public.v_a_replanifier where id = 'a0000000-0000-4000-8000-0000000000e3') = 0, 'sorti de la file';
  begin
    perform public.replanifier_arret('a0000000-0000-4000-8000-0000000000e3', 'a0000000-0000-4000-8000-0000000000f9');
    assert false, 'pas deux replanifications du même arrêt';
  exception when raise_exception then null;
  end;
end $$;

-- Créneau à cheval sur minuit (23 h → 1 h, heure de Paris) : la replanification garde sa durée.
reset role;
insert into public.arrets (id, societe_id, tournee_id, ordre, adresse, ville, lat, lon, creneau_debut, creneau_fin, client_nom, statut) values
  ('a0000000-0000-4000-8000-0000000000e8', 'a0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-0000000000f1', 8,
   '11 rue de la Marne', 'Nantes', 47.2158, -1.5538, '2026-12-04 23:00+01', '2026-12-05 01:00+01', 'M. Tard', 'echec');
set role authenticated;
set request.jwt.claim.sub = 'a0000000-0000-4000-8000-00000000eeee';
do $$
declare v_nouveau uuid;
begin
  v_nouveau := public.replanifier_arret('a0000000-0000-4000-8000-0000000000e8', 'a0000000-0000-4000-8000-0000000000f9');
  assert (select creneau_debut from public.arrets where id = v_nouveau) = '2026-12-05 23:00+01'::timestamptz, 'début : même heure locale, le jour de la tournée cible';
  assert (select creneau_fin - creneau_debut from public.arrets where id = v_nouveau) = interval '2 hours', 'créneau passant minuit : durée conservée';
end $$;

-- RGPD : replanifier loin prolonge la conservation du numéro jusqu'au nouveau passage (+ délai),
-- sans jamais la raccourcir ; sinon la purge effacerait le numéro avant l'appel « 5 min ».
reset role;
insert into public.clients (id, societe_id, nom, telephone, supprimer_telephone_le) values
  ('a0000000-0000-4000-8000-0000000000c7', 'a0000000-0000-4000-8000-000000000001', 'Mme Absente', '+33639980007', '2026-12-10');
insert into public.arrets (id, societe_id, tournee_id, ordre, adresse, ville, lat, lon, creneau_debut, creneau_fin, client_id, client_nom, statut) values
  ('a0000000-0000-4000-8000-0000000000e7', 'a0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-0000000000f1', 7,
   '5 rue Kervégan', 'Nantes', 47.2128, -1.5545, '2026-12-04 14:00+01', '2026-12-04 16:00+01', 'a0000000-0000-4000-8000-0000000000c7', 'Mme Absente', 'reporte');
insert into public.tournees (id, societe_id, depot_id, livreur_id, date, statut) values
  ('a0000000-0000-4000-8000-0000000000fa', 'a0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-0000000000d1',
   'a0000000-0000-4000-8000-0000000000a1', '2027-03-01', 'brouillon');
set role authenticated;
set request.jwt.claim.sub = 'a0000000-0000-4000-8000-00000000eeee';
select public.replanifier_arret('a0000000-0000-4000-8000-0000000000e7', 'a0000000-0000-4000-8000-0000000000fa') as replanifie_loin \gset
reset role;
do $$
begin
  assert (select supprimer_telephone_le from public.clients where id = 'a0000000-0000-4000-8000-0000000000c7') = '2027-03-31'::date,
    'numéro conservé jusqu''au nouveau passage + 30 jours (délai par défaut)';
  update public.clients set supprimer_telephone_le = '2027-12-31' where id = 'a0000000-0000-4000-8000-0000000000c7';
end $$;
-- Une replanification plus proche ne raccourcit pas une conservation déjà plus longue.
update public.arrets set statut = 'reporte' where id = :'replanifie_loin';
set role authenticated;
set request.jwt.claim.sub = 'a0000000-0000-4000-8000-00000000eeee';
select public.replanifier_arret(:'replanifie_loin', 'a0000000-0000-4000-8000-0000000000f9') is not null as ok \gset
reset role;
do $$
begin
  assert (select supprimer_telephone_le from public.clients where id = 'a0000000-0000-4000-8000-0000000000c7') = '2027-12-31'::date,
    'jamais raccourcie';
end $$;

-- Étanchéité : la société B ne touche à rien de A.
reset role;
insert into auth.users (id) values ('b0000000-0000-4000-8000-00000000eeee');
insert into public.profils (id, societe_id, role) values ('b0000000-0000-4000-8000-00000000eeee', 'b0000000-0000-4000-8000-000000000001', 'manager');
set role authenticated;
set request.jwt.claim.sub = 'b0000000-0000-4000-8000-00000000eeee';
do $$
begin
  begin
    perform public.reaffecter_arret('a0000000-0000-4000-8000-0000000000e2', 'b0000000-0000-4000-8000-0000000000f1');
    assert false, 'manager B : arrêt de A introuvable';
  exception when raise_exception then null;
  end;
  assert (select count(*) from public.v_a_replanifier) = 0, 'manager B : file À replanifier de A invisible';
end $$;

\echo 'MVP manager (import, publication, réaffectation, replanification) : tous les tests passent.'
