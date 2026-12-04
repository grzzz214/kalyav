-- =============================================================================
-- Kalyav Livraison : phase 2 (décisions du 4 décembre 2026)
--  1. Le livreur choisit librement l'ordre des arrêts (arret_mis_en_attente).
--  2. Chaque société cliente choisit son fournisseur télécom (identifiants en écriture seule).
--  3. MVP manager : import, publication, réaffectation, replanification, équipe, mises à jour en direct.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Nouveaux types d'événements
-- -----------------------------------------------------------------------------

alter table public.evenements drop constraint evenements_type_check;
alter table public.evenements add constraint evenements_type_check check (
  type in (
    'journee_debut', 'pause', 'reprise', 'journee_fin', 'position', 'arret_depart', 'client_notifie', 'client_reponse',
    'consigne_client', 'arret_arrivee', 'livraison_ok', 'livraison_echec', 'arret_reporte', 'arret_mis_en_attente',
    'tournee_modifiee', 'signalement', 'incident'
  )
);

drop policy evenements_insertion_livreur on public.evenements;
create policy evenements_insertion_livreur on public.evenements for insert with check (
  societe_id = public.societe_courante()
  and livreur_id = public.livreur_courant()
  and type in (
    'journee_debut', 'pause', 'reprise', 'journee_fin', 'position', 'arret_depart', 'arret_arrivee',
    'livraison_ok', 'livraison_echec', 'arret_reporte', 'arret_mis_en_attente', 'signalement', 'incident'
  )
);

drop policy evenements_lecture_livreur on public.evenements;
create policy evenements_lecture_livreur on public.evenements for select using (
  livreur_id = public.livreur_courant() and type in ('client_notifie', 'client_reponse', 'consigne_client', 'tournee_modifiee')
);

-- Projection : mêmes règles qu'avant, plus le changement d'ordre.
create or replace function public.projeter_evenement() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_etat text;
  v_etat_le timestamptz;
begin
  case new.type
    when 'position' then
      select e.type, e.horodatage_appareil into v_etat, v_etat_le
      from public.evenements e
      where e.livreur_id = new.livreur_id and e.type in ('journee_debut', 'pause', 'reprise', 'journee_fin')
      order by e.horodatage_appareil desc
      limit 1;
      if v_etat in ('journee_debut', 'reprise') and new.horodatage_appareil >= v_etat_le then
        insert into public.positions_live (livreur_id, societe_id, tournee_id, lat, lon, precision_m, horodatage)
        values (new.livreur_id, new.societe_id, new.tournee_id, new.lat, new.lon, new.precision_m, new.horodatage_appareil)
        on conflict (livreur_id) do update
          set lat = excluded.lat, lon = excluded.lon, precision_m = excluded.precision_m,
              tournee_id = excluded.tournee_id, horodatage = excluded.horodatage
          where positions_live.horodatage < excluded.horodatage;
      end if;
    when 'pause', 'journee_fin' then
      delete from public.positions_live where livreur_id = new.livreur_id;
      if new.type = 'journee_fin' and new.tournee_id is not null then
        update public.tournees set statut = 'terminee' where id = new.tournee_id and statut <> 'terminee';
      end if;
    when 'journee_debut' then
      if new.tournee_id is not null then
        update public.tournees set statut = 'en_cours' where id = new.tournee_id and statut = 'publiee';
      end if;
    when 'arret_depart' then
      -- Filet de sécurité : un seul arrêt actif par tournée, même si un événement
      -- « arret_mis_en_attente » s'est perdu.
      update public.arrets set statut = 'a_faire'
      where tournee_id = (select tournee_id from public.arrets where id = new.arret_id)
        and id <> new.arret_id and statut in ('en_route', 'sur_place');
      update public.arrets set statut = 'en_route' where id = new.arret_id and statut = 'a_faire';
    when 'arret_mis_en_attente' then
      update public.arrets set statut = 'a_faire' where id = new.arret_id and statut in ('en_route', 'sur_place');
    when 'arret_arrivee' then
      update public.arrets set statut = 'sur_place' where id = new.arret_id and statut in ('a_faire', 'en_route');
    when 'livraison_ok' then
      update public.arrets set statut = 'livre', livre_le = new.horodatage_appareil where id = new.arret_id;
      update public.suivis set expire_le = now() where arret_id = new.arret_id and expire_le is null;
    when 'livraison_echec' then
      update public.arrets set statut = 'echec', motif_echec = new.donnees ->> 'motif' where id = new.arret_id;
      update public.suivis set expire_le = now() where arret_id = new.arret_id and expire_le is null;
    when 'arret_reporte' then
      update public.arrets set statut = 'reporte', motif_echec = 'client_absent_annonce' where id = new.arret_id;
      update public.suivis set expire_le = now() where arret_id = new.arret_id and expire_le is null;
    else
      null;
  end case;
  return null;
end $$;

-- -----------------------------------------------------------------------------
-- 2. Fournisseur télécom au choix de chaque société cliente
-- -----------------------------------------------------------------------------

-- Aucune règle RLS : seules les fonctions serveur (rôle service) lisent cette table.
-- Les identifiants s'écrivent par definir_telephonie() et ne sont JAMAIS relus par l'API.
-- AMÉLIORATION prévue : les ranger dans Supabase Vault (chiffrement au repos dédié).
create table public.telephonie_societes (
  societe_id uuid primary key references public.societes (id) on delete cascade,
  fournisseur text not null default 'journal' check (fournisseur in ('journal', 'twilio')),
  numero_sms text,
  numero_appel text,
  identifiants jsonb not null default '{}'::jsonb,
  maj_le timestamptz not null default now(),
  maj_par uuid
);
alter table public.telephonie_societes enable row level security;

-- Ce que l'admin peut relire : jamais les secrets, seulement s'ils sont définis.
create function public.telephonie_configuration()
returns table (fournisseur text, numero_sms text, numero_appel text, identifiants_definis boolean, maj_le timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if public.role_courant() is distinct from 'admin' then
    raise exception 'accès refusé';
  end if;
  return query
    select coalesce(t.fournisseur, 'journal'), t.numero_sms, t.numero_appel, coalesce(t.identifiants <> '{}'::jsonb, false), t.maj_le
    from (select 1) x
    left join public.telephonie_societes t on t.societe_id = public.societe_courante();
end $$;

-- p_identifiants null : on garde les identifiants déjà enregistrés (changer un numéro sans les ressaisir).
create function public.definir_telephonie(p_fournisseur text, p_numero_sms text, p_numero_appel text, p_identifiants jsonb)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_societe uuid := public.societe_courante();
  v_identifiants jsonb;
begin
  if public.role_courant() is distinct from 'admin' then
    raise exception 'accès refusé';
  end if;
  if p_fournisseur not in ('journal', 'twilio') then
    raise exception 'fournisseur inconnu : %', p_fournisseur;
  end if;
  select coalesce(p_identifiants, (select identifiants from public.telephonie_societes where societe_id = v_societe), '{}'::jsonb)
    into v_identifiants;
  if p_fournisseur = 'twilio' then
    if coalesce(v_identifiants ->> 'account_sid', '') !~ '^AC[0-9a-fA-F]{32}$' or length(coalesce(v_identifiants ->> 'auth_token', '')) < 16 then
      raise exception 'identifiants Twilio invalides';
    end if;
    if coalesce(p_numero_appel, '') !~ '^\+[1-9][0-9]{6,14}$' or coalesce(p_numero_sms, '') = '' then
      raise exception 'numéros d''envoi invalides (format international attendu, ex. +33…)';
    end if;
  end if;
  insert into public.telephonie_societes (societe_id, fournisseur, numero_sms, numero_appel, identifiants, maj_le, maj_par)
  values (v_societe, p_fournisseur, p_numero_sms, p_numero_appel, v_identifiants, now(), auth.uid())
  on conflict (societe_id) do update
    set fournisseur = excluded.fournisseur, numero_sms = excluded.numero_sms, numero_appel = excluded.numero_appel,
        identifiants = excluded.identifiants, maj_le = now(), maj_par = auth.uid();
  insert into public.journal_acces (societe_id, utilisateur_id, objet, detail)
  values (v_societe, auth.uid(), 'telephonie', jsonb_build_object('fournisseur', p_fournisseur));
end $$;

revoke execute on function public.telephonie_configuration() from public, anon;
revoke execute on function public.definir_telephonie(text, text, text, jsonb) from public, anon;

-- -----------------------------------------------------------------------------
-- 3. MVP manager
-- -----------------------------------------------------------------------------

alter table public.tournees add column nom text;
alter table public.tournees add column heure_debut_prevue timestamptz;
alter table public.arrets add column heure_prevue timestamptz;
alter table public.arrets add column replanifie_depuis uuid references public.arrets (id) on delete set null;
alter table public.arrets add column replanifie_vers uuid references public.arrets (id) on delete set null;

-- Prévenir le téléphone du livreur qu'une tournée publiée a changé (lu par son interrogation périodique).
create function public.signaler_tournee_modifiee(p_tournee uuid, p_ajoutes uuid[], p_retires uuid[], p_modifies uuid[])
returns void
language plpgsql security definer set search_path = public as $$
declare
  t record;
begin
  select id, societe_id, livreur_id, statut into t from public.tournees where id = p_tournee;
  if t.livreur_id is null or t.statut not in ('publiee', 'en_cours') then
    return;
  end if;
  insert into public.evenements (id, societe_id, type, livreur_id, tournee_id, horodatage_appareil, donnees)
  values (gen_random_uuid(), t.societe_id, 'tournee_modifiee', t.livreur_id, t.id, now(),
          jsonb_build_object('ajoutes', to_jsonb(coalesce(p_ajoutes, '{}')), 'retires', to_jsonb(coalesce(p_retires, '{}')), 'modifies', to_jsonb(coalesce(p_modifies, '{}'))));
end $$;

-- Import d'une tournée préparée (étapes 1 à 3 de la préparation) en une transaction.
-- Les clients sont créés ici : leur téléphone n'est jamais exposé au livreur.
create function public.importer_tournee(p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_societe uuid := public.societe_courante();
  v_tournee uuid := gen_random_uuid();
  v_client uuid;
  a jsonb;
begin
  if not public.est_encadrant() then
    raise exception 'accès refusé';
  end if;
  if not exists (select 1 from public.depots where id = (p ->> 'depot_id')::uuid and societe_id = v_societe) then
    raise exception 'dépôt inconnu';
  end if;
  if jsonb_array_length(coalesce(p -> 'arrets', '[]')) = 0 or jsonb_array_length(p -> 'arrets') > 400 then
    raise exception 'une tournée compte de 1 à 400 arrêts';
  end if;
  insert into public.tournees (id, societe_id, depot_id, date, statut, nom, heure_debut_prevue)
  values (v_tournee, v_societe, (p ->> 'depot_id')::uuid, (p ->> 'date')::date, 'brouillon', p ->> 'nom', (p ->> 'heure_debut_prevue')::timestamptz);
  for a in select value from jsonb_array_elements(p -> 'arrets') loop
    insert into public.clients (societe_id, nom, telephone, sms_seulement, supprimer_telephone_le)
    values (v_societe, a ->> 'client_nom', nullif(a ->> 'telephone', ''), coalesce((a ->> 'sms_seulement')::boolean, false),
            (p ->> 'date')::date + public.delai_conservation_telephone(v_societe))
    returning id into v_client;
    insert into public.arrets (societe_id, tournee_id, ordre, adresse, ville, lat, lon, creneau_debut, creneau_fin, attributs, acces,
                               client_id, client_nom, sms_seulement, colis, preuve_exigee, heure_prevue)
    values (v_societe, v_tournee, (a ->> 'ordre')::int, a ->> 'adresse', a ->> 'ville', (a ->> 'lat')::float8, (a ->> 'lon')::float8,
            (a ->> 'creneau_debut')::timestamptz, (a ->> 'creneau_fin')::timestamptz,
            coalesce((select array_agg(x) from jsonb_array_elements_text(a -> 'attributs') x), '{}'),
            coalesce(a -> 'acces', '{}'), v_client, a ->> 'client_nom', coalesce((a ->> 'sms_seulement')::boolean, false),
            coalesce(a -> 'colis', '{"nombre": 1, "poidsKg": null, "references": []}'), coalesce(a ->> 'preuve_exigee', 'photo'),
            (a ->> 'heure_prevue')::timestamptz);
  end loop;
  insert into public.journal_acces (societe_id, utilisateur_id, objet, objet_id, detail)
  values (v_societe, auth.uid(), 'import_tournee', v_tournee, jsonb_build_object('arrets', jsonb_array_length(p -> 'arrets')));
  return v_tournee;
end $$;

create function public.societe_reglage_int(p_societe uuid, p_cle text) returns integer
language sql stable security definer set search_path = public as $$
  select (reglages ->> p_cle)::integer from public.societes where id = p_societe
$$;

-- RGPD : jours de conservation du numéro d'un client après son passage. 30 par défaut, borné à 1–90
-- même si le réglage JSON est modifié à la main.
create function public.delai_conservation_telephone(p_societe uuid) returns integer
language sql stable security definer set search_path = public as $$
  select least(greatest(coalesce(public.societe_reglage_int(p_societe, 'conservation_telephones_jours'), 30), 1), 90)
$$;

create function public.affecter_tournee(p_tournee uuid, p_livreur uuid, p_vehicule uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_societe uuid := public.societe_courante();
begin
  if not public.est_encadrant() then
    raise exception 'accès refusé';
  end if;
  if not exists (select 1 from public.livreurs where id = p_livreur and societe_id = v_societe and actif)
     or not exists (select 1 from public.vehicules where id = p_vehicule and societe_id = v_societe and actif) then
    raise exception 'livreur ou véhicule inconnu';
  end if;
  update public.tournees set livreur_id = p_livreur, vehicule_id = p_vehicule
  where id = p_tournee and societe_id = v_societe and statut = 'brouillon';
  if not found then
    raise exception 'tournée introuvable ou déjà publiée';
  end if;
end $$;

-- Étape 5 : la tournée apparaît dans l'app du livreur à sa prise de poste.
create function public.publier_tournee(p_tournee uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_societe uuid := public.societe_courante();
begin
  if not public.est_encadrant() then
    raise exception 'accès refusé';
  end if;
  update public.tournees set statut = 'publiee', publiee_le = now()
  where id = p_tournee and societe_id = v_societe and statut = 'brouillon' and livreur_id is not null and vehicule_id is not null;
  if not found then
    raise exception 'tournée à affecter (livreur et véhicule) avant publication';
  end if;
  insert into public.journal_acces (societe_id, utilisateur_id, objet, objet_id) values (v_societe, auth.uid(), 'publication', p_tournee);
end $$;

-- Réaffecter un arrêt pas encore commencé à une autre tournée ; les deux livreurs sont prévenus.
create function public.reaffecter_arret(p_arret uuid, p_tournee uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_societe uuid := public.societe_courante();
  v_source uuid;
begin
  if not public.est_encadrant() then
    raise exception 'accès refusé';
  end if;
  select tournee_id into v_source from public.arrets where id = p_arret and societe_id = v_societe and statut = 'a_faire' for update;
  if v_source is null then
    raise exception 'arrêt introuvable, déjà commencé ou terminé';
  end if;
  if not exists (select 1 from public.tournees where id = p_tournee and societe_id = v_societe and statut <> 'terminee') then
    raise exception 'tournée cible introuvable ou terminée';
  end if;
  if v_source = p_tournee then
    return;
  end if;
  update public.arrets
  set tournee_id = p_tournee, ordre = (select coalesce(max(ordre), 0) + 1 from public.arrets where tournee_id = p_tournee)
  where id = p_arret;
  perform public.signaler_tournee_modifiee(v_source, '{}', array[p_arret], '{}');
  perform public.signaler_tournee_modifiee(p_tournee, array[p_arret], '{}', '{}');
  insert into public.journal_acces (societe_id, utilisateur_id, objet, objet_id, detail)
  values (v_societe, auth.uid(), 'reaffectation', p_arret, jsonb_build_object('de', v_source, 'vers', p_tournee));
end $$;

-- Nouveau passage pour un arrêt reporté ou en échec : une copie « à faire » dans la tournée cible,
-- l'original reste dans l'historique (et dans les indicateurs du jour où il a échoué).
create function public.replanifier_arret(p_arret uuid, p_tournee uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_societe uuid := public.societe_courante();
  v_nouveau uuid := gen_random_uuid();
begin
  if not public.est_encadrant() then
    raise exception 'accès refusé';
  end if;
  if not exists (select 1 from public.arrets where id = p_arret and societe_id = v_societe and statut in ('reporte', 'echec') and replanifie_vers is null) then
    raise exception 'arrêt introuvable ou déjà replanifié';
  end if;
  if not exists (select 1 from public.tournees where id = p_tournee and societe_id = v_societe and statut <> 'terminee') then
    raise exception 'tournée cible introuvable ou terminée';
  end if;
  insert into public.arrets (id, societe_id, tournee_id, ordre, adresse, ville, lat, lon, creneau_debut, creneau_fin, attributs, acces,
                             client_id, client_nom, sms_seulement, colis, preuve_exigee, photo_depot_url, replanifie_depuis)
  select v_nouveau, societe_id, p_tournee, (select coalesce(max(ordre), 0) + 1 from public.arrets where tournee_id = p_tournee),
         adresse, ville, lat, lon,
         -- Même créneau en heure locale de la société, au jour de la tournée cible.
         ((select t.date from public.tournees t where t.id = p_tournee) + (a.creneau_debut at time zone s.fuseau)::time) at time zone s.fuseau,
         ((select t.date from public.tournees t where t.id = p_tournee) + (a.creneau_fin at time zone s.fuseau)::time) at time zone s.fuseau,
         attributs, acces, client_id, client_nom, sms_seulement, colis, preuve_exigee, photo_depot_url, a.id
  from public.arrets a join public.societes s on s.id = a.societe_id
  where a.id = p_arret;
  update public.arrets set replanifie_vers = v_nouveau where id = p_arret;
  -- RGPD : sans cela, la purge pourrait effacer le numéro avant le nouveau passage (appel « 5 min » impossible).
  -- Prolongée jusqu'au nouveau passage + délai, jamais raccourcie ; une absence de date reste une absence de date.
  update public.clients c
  set supprimer_telephone_le = greatest(c.supprimer_telephone_le,
        (select t.date from public.tournees t where t.id = p_tournee) + public.delai_conservation_telephone(v_societe))
  where c.id = (select a.client_id from public.arrets a where a.id = p_arret) and c.supprimer_telephone_le is not null;
  perform public.signaler_tournee_modifiee(p_tournee, array[v_nouveau], '{}', '{}');
  insert into public.journal_acces (societe_id, utilisateur_id, objet, objet_id, detail)
  values (v_societe, auth.uid(), 'replanification', p_arret, jsonb_build_object('vers', p_tournee));
  return v_nouveau;
end $$;

-- File « À replanifier » : reportés et échecs pas encore remis dans une tournée.
create view public.v_a_replanifier with (security_invoker = true) as
select a.id, a.societe_id, a.tournee_id, t.date, t.livreur_id, a.ordre, a.adresse, a.ville, a.client_nom, a.statut,
       a.motif_echec, a.creneau_debut, a.creneau_fin, a.attributs
from public.arrets a
join public.tournees t on t.id = a.tournee_id
where a.statut in ('reporte', 'echec') and a.replanifie_vers is null;

revoke execute on function public.signaler_tournee_modifiee(uuid, uuid[], uuid[], uuid[]) from public, anon, authenticated;
revoke execute on function public.societe_reglage_int(uuid, text) from public, anon, authenticated;
revoke execute on function public.delai_conservation_telephone(uuid) from public, anon, authenticated;
revoke execute on function public.importer_tournee(jsonb) from public, anon;
revoke execute on function public.affecter_tournee(uuid, uuid, uuid) from public, anon;
revoke execute on function public.publier_tournee(uuid) from public, anon;
revoke execute on function public.reaffecter_arret(uuid, uuid) from public, anon;
revoke execute on function public.replanifier_arret(uuid, uuid) from public, anon;

-- -----------------------------------------------------------------------------
-- 4. Photos de preuve (Supabase Storage) : oubli de la phase 1
-- Chemin : <société>/<livreur>/<photo>.jpg. Le livreur dépose dans SON dossier ;
-- l'encadrement de la société lit. Ignoré hors Supabase (pas de schéma storage).
-- -----------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'objects') then
    insert into storage.buckets (id, name, public) values ('preuves', 'preuves', false) on conflict (id) do nothing;
    execute $p$create policy preuves_depot_livreur on storage.objects for insert to authenticated with check (
      bucket_id = 'preuves'
      and (storage.foldername(name))[1] = public.societe_courante()::text
      and (storage.foldername(name))[2] = public.livreur_courant()::text
    )$p$;
    execute $p$create policy preuves_lecture_encadrants on storage.objects for select to authenticated using (
      bucket_id = 'preuves' and (storage.foldername(name))[1] = public.societe_courante()::text and public.est_encadrant()
    )$p$;
  end if;
end $$;
