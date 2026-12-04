-- =============================================================================
-- Commandes, colis et scan des étiquettes (décision F11 : le logiciel à remplacer sert
-- à la livraison, aux commandes et au scan des étiquettes ; étape 2 du remplacement).
--
--   expediteurs  les clients de la société de livraison (e-commerçants, enseignes) ;
--                clé d'API optionnelle, stockée hachée, montrée une seule fois.
--   commandes    une livraison demandée : destinataire, adresse, colis. Reçue par l'API,
--                ou créée par l'import CSV. Liée à l'arrêt de sa tentative en cours.
--   colis        identité du colis = code-barres de son étiquette (unique par société) ;
--                cycle : annoncé → au dépôt → chargé → livré | échec → (retour) au dépôt.
--   scans        historique de chaque lecture d'étiquette (dépôt, chargement, livraison).
--
-- Le téléphone du livreur ne lit pas ces tables : les codes attendus arrivent dans le JSON
-- « colis » de l'arrêt. Ses scans remontent par le journal (événement colis_scanne).
-- =============================================================================

-- 1. Nouvel événement du téléphone ------------------------------------------------
alter table public.evenements drop constraint evenements_type_check;
alter table public.evenements add constraint evenements_type_check check (
  type in (
    'journee_debut', 'pause', 'reprise', 'journee_fin', 'position', 'arret_depart', 'client_notifie', 'client_reponse',
    'consigne_client', 'arret_arrivee', 'livraison_ok', 'livraison_echec', 'arret_reporte', 'arret_mis_en_attente',
    'colis_scanne', 'tournee_modifiee', 'signalement', 'incident'
  )
);

drop policy evenements_insertion_livreur on public.evenements;
create policy evenements_insertion_livreur on public.evenements for insert with check (
  societe_id = public.societe_courante()
  and livreur_id = public.livreur_courant()
  and type in (
    'journee_debut', 'pause', 'reprise', 'journee_fin', 'position', 'arret_depart', 'arret_arrivee',
    'livraison_ok', 'livraison_echec', 'arret_reporte', 'arret_mis_en_attente', 'colis_scanne', 'signalement', 'incident'
  )
  and (type <> 'position' or public.position_autorisee(livreur_id))
);

-- 2. Tables ------------------------------------------------------------------------
create table public.expediteurs (
  id uuid primary key default gen_random_uuid(),
  societe_id uuid not null references public.societes (id) on delete cascade,
  nom text not null check (length(nom) between 1 and 120),
  -- Empreinte SHA-256 de la clé d'API ; la clé elle-même n'est jamais stockée.
  cle_api_empreinte text unique,
  cle_api_debut text,
  cle_api_creee_le timestamptz,
  actif boolean not null default true,
  cree_le timestamptz not null default now(),
  unique (societe_id, nom)
);

create table public.commandes (
  id uuid primary key default gen_random_uuid(),
  societe_id uuid not null references public.societes (id) on delete cascade,
  expediteur_id uuid references public.expediteurs (id) on delete set null,
  reference text not null check (length(reference) between 1 and 80),
  client_id uuid references public.clients (id) on delete set null,
  destinataire text not null,
  adresse text not null,
  code_postal text not null default '',
  ville text not null default '',
  date_souhaitee date,
  heure_debut time,
  heure_fin time,
  consignes text,
  attributs text[] not null default '{}',
  statut text not null default 'a_planifier' check (statut in ('a_planifier', 'planifiee', 'livree', 'en_echec', 'annulee')),
  arret_id uuid references public.arrets (id) on delete set null,
  source text not null default 'import' check (source in ('import', 'api')),
  cree_le timestamptz not null default now(),
  maj_le timestamptz not null default now()
);
-- Une référence par expéditeur : l'API est idempotente (renvoyer la même commande la met à jour).
create unique index commandes_reference on public.commandes (societe_id, coalesce(expediteur_id, '00000000-0000-0000-0000-000000000000'::uuid), reference);
create index commandes_arret on public.commandes (arret_id);
create index commandes_statut on public.commandes (societe_id, statut);

create table public.colis (
  id uuid primary key default gen_random_uuid(),
  societe_id uuid not null references public.societes (id) on delete cascade,
  commande_id uuid not null references public.commandes (id) on delete cascade,
  code_barres text not null check (code_barres ~ '^[\x21-\x7E]{1,64}$'),
  poids_kg numeric check (poids_kg is null or poids_kg between 0 and 1000),
  statut text not null default 'annonce' check (statut in ('annonce', 'au_depot', 'charge', 'livre', 'echec')),
  maj_le timestamptz not null default now(),
  unique (societe_id, code_barres)
);
create index colis_commande on public.colis (commande_id);

create table public.scans (
  id uuid primary key default gen_random_uuid(),
  societe_id uuid not null references public.societes (id) on delete cascade,
  colis_id uuid references public.colis (id) on delete cascade,
  code text not null,
  etape text not null check (etape in ('reception', 'chargement', 'livraison', 'retour')),
  resultat text not null check (resultat in ('ok', 'inconnu', 'deja_fait', 'hors_tournee')),
  livreur_id uuid references public.livreurs (id) on delete set null,
  utilisateur_id uuid,
  tournee_id uuid references public.tournees (id) on delete set null,
  arret_id uuid references public.arrets (id) on delete set null,
  horodatage timestamptz not null default now()
);
create index scans_colis on public.scans (colis_id, horodatage);
create index scans_societe on public.scans (societe_id, horodatage);

alter table public.expediteurs enable row level security;
alter table public.commandes enable row level security;
alter table public.colis enable row level security;
alter table public.scans enable row level security;

-- Lecture par l'encadrement de la société ; écritures par les fonctions ci-dessous seulement.
create policy expediteurs_encadrants on public.expediteurs for select using (societe_id = public.societe_courante() and public.est_encadrant());
create policy commandes_encadrants on public.commandes for select using (societe_id = public.societe_courante() and public.est_encadrant());
create policy colis_encadrants on public.colis for select using (societe_id = public.societe_courante() and public.est_encadrant());
create policy scans_encadrants on public.scans for select using (societe_id = public.societe_courante() and public.est_encadrant());

-- 3. Projection : scans du livreur, livraison et échec -------------------------------
create function public.projeter_colis() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_code text;
  v_colis record;
  v_resultat text;
begin
  if new.type = 'colis_scanne' then
    v_code := upper(new.donnees ->> 'code');
    select k.id, k.statut, c.arret_id, a.tournee_id
      into v_colis
      from public.colis k
      join public.commandes c on c.id = k.commande_id
      left join public.arrets a on a.id = c.arret_id
      where k.societe_id = new.societe_id and k.code_barres = v_code;
    if v_colis.id is null then
      v_resultat := 'inconnu';
    elsif new.donnees ->> 'etape' = 'chargement' then
      if v_colis.tournee_id is distinct from new.tournee_id then
        v_resultat := 'hors_tournee';
      elsif v_colis.statut = 'charge' then
        v_resultat := 'deja_fait';
      else
        v_resultat := 'ok';
        update public.colis set statut = 'charge', maj_le = now() where id = v_colis.id and statut <> 'livre';
      end if;
    else -- livraison : preuve de remise ; le statut suit livraison_ok
      v_resultat := case when v_colis.arret_id = new.arret_id then 'ok' else 'hors_tournee' end;
    end if;
    insert into public.scans (societe_id, colis_id, code, etape, resultat, livreur_id, tournee_id, arret_id, horodatage)
    values (new.societe_id, v_colis.id, v_code, new.donnees ->> 'etape', v_resultat, new.livreur_id, new.tournee_id, new.arret_id, new.horodatage_appareil);
  elsif new.type = 'livraison_ok' and new.arret_id is not null then
    update public.commandes set statut = 'livree', maj_le = now() where arret_id = new.arret_id and statut <> 'annulee';
    update public.colis set statut = 'livre', maj_le = now()
      where commande_id in (select id from public.commandes where arret_id = new.arret_id);
  elsif new.type in ('livraison_echec', 'arret_reporte') and new.arret_id is not null then
    update public.commandes set statut = 'en_echec', maj_le = now() where arret_id = new.arret_id and statut = 'planifiee';
    update public.colis set statut = 'echec', maj_le = now()
      where commande_id in (select id from public.commandes where arret_id = new.arret_id) and statut <> 'livre';
  end if;
  return null;
end $$;

-- Après la projection des arrêts (les déclencheurs d'un même moment partent par ordre alphabétique).
create trigger evenements_projeter_colis after insert on public.evenements
  for each row when (new.type in ('colis_scanne', 'livraison_ok', 'livraison_echec', 'arret_reporte'))
  execute function public.projeter_colis();

-- Replanification : la commande suit son nouvel arrêt ; ses colis gardent leur identité.
create function public.suivre_commandes_replanifiees() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_date date := (select t.date from public.tournees t join public.arrets a on a.tournee_id = t.id where a.id = new.replanifie_vers);
begin
  update public.commandes set arret_id = new.replanifie_vers, statut = 'planifiee', maj_le = now() where arret_id = new.id;
  -- RGPD : comme pour l'arrêt (D22), le numéro reste disponible jusqu'au nouveau passage + délai.
  update public.clients cl set supprimer_telephone_le = greatest(cl.supprimer_telephone_le, v_date + public.delai_conservation_telephone(cl.societe_id))
    where cl.id in (select client_id from public.commandes where arret_id = new.replanifie_vers) and cl.supprimer_telephone_le is not null;
  return null;
end $$;

create trigger arrets_replanifies after update of replanifie_vers on public.arrets
  for each row when (old.replanifie_vers is null and new.replanifie_vers is not null)
  execute function public.suivre_commandes_replanifiees();

-- 4. Import : chaque arrêt devient (ou reprend) une commande avec ses colis ------------
create or replace function public.importer_tournee(p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_societe uuid := public.societe_courante();
  v_tournee uuid := gen_random_uuid();
  v_client uuid;
  v_arret uuid;
  v_expediteur uuid;
  v_code text;
  v_commande uuid;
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
    v_commande := nullif(a ->> 'commande_id', '')::uuid;
    if v_commande is not null then
      -- Commande reçue par l'API : son destinataire existe déjà.
      select client_id into v_client from public.commandes
        where id = v_commande and societe_id = v_societe and statut in ('a_planifier', 'en_echec');
      if not found then
        raise exception 'commande introuvable ou déjà planifiée';
      end if;
    else
      insert into public.clients (societe_id, nom, telephone, sms_seulement, supprimer_telephone_le)
      values (v_societe, a ->> 'client_nom', nullif(a ->> 'telephone', ''), coalesce((a ->> 'sms_seulement')::boolean, false),
              (p ->> 'date')::date + public.delai_conservation_telephone(v_societe))
      returning id into v_client;
    end if;
    insert into public.arrets (societe_id, tournee_id, ordre, adresse, ville, lat, lon, creneau_debut, creneau_fin, attributs, acces,
                               client_id, client_nom, sms_seulement, colis, preuve_exigee, heure_prevue)
    values (v_societe, v_tournee, (a ->> 'ordre')::int, a ->> 'adresse', a ->> 'ville', (a ->> 'lat')::float8, (a ->> 'lon')::float8,
            (a ->> 'creneau_debut')::timestamptz, (a ->> 'creneau_fin')::timestamptz,
            coalesce((select array_agg(x) from jsonb_array_elements_text(a -> 'attributs') x), '{}'),
            coalesce(a -> 'acces', '{}'), v_client, a ->> 'client_nom',
            case when v_commande is not null then (select sms_seulement from public.clients where id = v_client)
                 else coalesce((a ->> 'sms_seulement')::boolean, false) end,
            coalesce(a -> 'colis', '{"nombre": 1, "poidsKg": null, "references": []}'), coalesce(a ->> 'preuve_exigee', 'photo'),
            (a ->> 'heure_prevue')::timestamptz)
    returning id into v_arret;

    if v_commande is not null then
      update public.commandes set arret_id = v_arret, statut = 'planifiee', maj_le = now() where id = v_commande;
    else
      v_expediteur := null;
      if nullif(trim(a ->> 'expediteur'), '') is not null then
        insert into public.expediteurs (societe_id, nom) values (v_societe, trim(a ->> 'expediteur'))
          on conflict (societe_id, nom) do update set nom = excluded.nom
          returning id into v_expediteur;
      end if;
      begin
        insert into public.commandes (societe_id, expediteur_id, reference, client_id, destinataire, adresse, ville, date_souhaitee,
                                      attributs, statut, arret_id, source)
        values (v_societe, v_expediteur, coalesce(nullif(trim(a ->> 'commande'), ''), 'IMPORT-' || left(v_arret::text, 8)), v_client,
                a ->> 'client_nom', a ->> 'adresse', coalesce(a ->> 'ville', ''), (p ->> 'date')::date,
                coalesce((select array_agg(x) from jsonb_array_elements_text(a -> 'attributs') x), '{}'), 'planifiee', v_arret, 'import')
        returning id into v_commande;
      exception when unique_violation then
        raise exception 'commande déjà importée : %', coalesce(a ->> 'commande', '?');
      end;
      for v_code in select upper(x) from jsonb_array_elements_text(coalesce(a -> 'colis' -> 'references', '[]')) x loop
        begin
          insert into public.colis (societe_id, commande_id, code_barres) values (v_societe, v_commande, v_code);
        exception when unique_violation then
          raise exception 'code-barres déjà utilisé : %', v_code;
        when check_violation then
          raise exception 'code-barres invalide : %', v_code;
        end;
      end loop;
    end if;
  end loop;
  insert into public.journal_acces (societe_id, utilisateur_id, objet, objet_id, detail)
  values (v_societe, auth.uid(), 'import_tournee', v_tournee, jsonb_build_object('arrets', jsonb_array_length(p -> 'arrets')));
  return v_tournee;
end $$;

-- 5. Scan au dépôt (douchette sur la console) ------------------------------------------
create function public.scanner_colis(p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_societe uuid := public.societe_courante();
  v_code text := upper(regexp_replace(coalesce(p_code, ''), '[[:space:][:cntrl:]]', '', 'g'));
  v_colis record;
  v_etape text := 'reception';
  v_resultat text;
  v_nouveau text;
begin
  if not public.est_encadrant() then
    raise exception 'accès refusé';
  end if;
  if v_code !~ '^[\x21-\x7E]{1,64}$' then
    raise exception 'code illisible';
  end if;
  select k.id, k.statut, c.reference, c.destinataire, c.adresse, c.ville, e.nom as expediteur
    into v_colis
    from public.colis k join public.commandes c on c.id = k.commande_id left join public.expediteurs e on e.id = c.expediteur_id
    where k.societe_id = v_societe and k.code_barres = v_code;
  if v_colis.id is null then
    v_resultat := 'inconnu';
  elsif v_colis.statut in ('au_depot', 'livre') then
    v_resultat := 'deja_fait';
  else
    -- Annoncé : réception. Échec ou encore chargé : retour au dépôt, prêt à repartir.
    v_etape := case when v_colis.statut = 'annonce' then 'reception' else 'retour' end;
    v_resultat := 'ok';
    v_nouveau := 'au_depot';
    update public.colis set statut = 'au_depot', maj_le = now() where id = v_colis.id;
  end if;
  insert into public.scans (societe_id, colis_id, code, etape, resultat, utilisateur_id)
  values (v_societe, v_colis.id, v_code, v_etape, v_resultat, auth.uid());
  return jsonb_build_object(
    'resultat', v_resultat, 'etape', v_etape, 'code', v_code,
    'statut', coalesce(v_nouveau, v_colis.statut),
    'reference', v_colis.reference, 'destinataire', v_colis.destinataire,
    'adresse', trim(concat_ws(' ', v_colis.adresse, v_colis.ville)), 'expediteur', v_colis.expediteur
  );
end $$;

-- 6. Expéditeurs et clés d'API ---------------------------------------------------------
create function public.creer_expediteur(p_nom text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
begin
  if not public.est_encadrant() then
    raise exception 'accès refusé';
  end if;
  insert into public.expediteurs (societe_id, nom) values (public.societe_courante(), trim(p_nom)) returning id into v_id;
  return v_id;
exception when unique_violation then
  raise exception 'expéditeur déjà enregistré';
end $$;

-- Montrée une seule fois ; l'administrateur seul peut en créer (elle ouvre l'entrée des commandes).
create function public.creer_cle_api(p_expediteur uuid) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_societe uuid := public.societe_courante();
  v_cle text := 'kx_' || replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
begin
  if public.role_courant() is distinct from 'admin' then
    raise exception 'réservé à l''administrateur';
  end if;
  update public.expediteurs
    set cle_api_empreinte = encode(sha256(convert_to(v_cle, 'UTF8')), 'hex'), cle_api_debut = left(v_cle, 11), cle_api_creee_le = now()
    where id = p_expediteur and societe_id = v_societe;
  if not found then
    raise exception 'expéditeur inconnu';
  end if;
  insert into public.journal_acces (societe_id, utilisateur_id, objet, objet_id, detail)
  values (v_societe, auth.uid(), 'cle_api', p_expediteur, jsonb_build_object('debut', left(v_cle, 11)));
  return v_cle;
end $$;

create function public.revoquer_cle_api(p_expediteur uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if public.role_courant() is distinct from 'admin' then
    raise exception 'réservé à l''administrateur';
  end if;
  update public.expediteurs set cle_api_empreinte = null, cle_api_debut = null, cle_api_creee_le = null
    where id = p_expediteur and societe_id = public.societe_courante();
  insert into public.journal_acces (societe_id, utilisateur_id, objet, objet_id, detail)
  values (public.societe_courante(), auth.uid(), 'cle_api', p_expediteur, '{"revoquee": true}'::jsonb);
end $$;

-- 7. API des expéditeurs (appelée par la fonction « commandes », rôle service) ------------
create function public.expediteur_par_cle(p_empreinte text) returns uuid
language sql stable security definer set search_path = public as $$
  select id from public.expediteurs where cle_api_empreinte = p_empreinte and actif
$$;

-- p : commande déjà validée et normalisée par _shared/commandes.ts.
create function public.recevoir_commande(p_expediteur uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_societe uuid := (select societe_id from public.expediteurs where id = p_expediteur and actif);
  v_existante record;
  v_client uuid;
  v_commande uuid;
  v_date date := nullif(p ->> 'dateSouhaitee', '')::date;
  k jsonb;
begin
  if v_societe is null then
    raise exception 'expéditeur inconnu';
  end if;
  select id, statut, client_id into v_existante from public.commandes
    where societe_id = v_societe and expediteur_id = p_expediteur and reference = p ->> 'reference';
  if v_existante.id is not null and v_existante.statut <> 'a_planifier' then
    return jsonb_build_object('conflit', true, 'id', v_existante.id, 'statut', v_existante.statut);
  end if;
  if v_existante.id is null then
    insert into public.clients (societe_id, nom, telephone, sms_seulement, supprimer_telephone_le)
    values (v_societe, p -> 'destinataire' ->> 'nom', p -> 'destinataire' ->> 'telephone', coalesce((p -> 'destinataire' ->> 'smsSeulement')::boolean, false),
            coalesce(v_date, current_date) + public.delai_conservation_telephone(v_societe))
    returning id into v_client;
    insert into public.commandes (societe_id, expediteur_id, reference, client_id, destinataire, adresse, code_postal, ville,
                                  date_souhaitee, heure_debut, heure_fin, consignes, attributs, source)
    values (v_societe, p_expediteur, p ->> 'reference', v_client, p -> 'destinataire' ->> 'nom', p ->> 'adresse', p ->> 'codePostal', p ->> 'ville',
            v_date, (p -> 'creneau' ->> 'debut')::time, (p -> 'creneau' ->> 'fin')::time, p ->> 'consignes',
            coalesce((select array_agg(x) from jsonb_array_elements_text(p -> 'attributs') x), '{}'), 'api')
    returning id into v_commande;
  else
    v_commande := v_existante.id;
    update public.clients set nom = p -> 'destinataire' ->> 'nom', telephone = p -> 'destinataire' ->> 'telephone',
      sms_seulement = coalesce((p -> 'destinataire' ->> 'smsSeulement')::boolean, false)
      where id = v_existante.client_id;
    update public.commandes set destinataire = p -> 'destinataire' ->> 'nom', adresse = p ->> 'adresse', code_postal = p ->> 'codePostal',
      ville = p ->> 'ville', date_souhaitee = v_date, heure_debut = (p -> 'creneau' ->> 'debut')::time, heure_fin = (p -> 'creneau' ->> 'fin')::time,
      consignes = p ->> 'consignes', attributs = coalesce((select array_agg(x) from jsonb_array_elements_text(p -> 'attributs') x), '{}'), maj_le = now()
      where id = v_commande;
    delete from public.colis where commande_id = v_commande;
  end if;
  for k in select value from jsonb_array_elements(p -> 'colis') loop
    begin
      insert into public.colis (societe_id, commande_id, code_barres, poids_kg)
      values (v_societe, v_commande, k ->> 'codeBarres', nullif(k ->> 'poidsKg', '')::numeric);
    exception when unique_violation then
      raise exception 'code-barres déjà utilisé : %', k ->> 'codeBarres';
    end;
  end loop;
  return jsonb_build_object('conflit', false, 'id', v_commande, 'statut', 'a_planifier', 'nouvelle', v_existante.id is null);
end $$;

-- Vu par l'expéditeur : statut, colis, tentatives. Jamais le livreur ni sa position.
create function public.etat_commande(p_expediteur uuid, p_reference text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'reference', c.reference,
    'statut', c.statut,
    'livree_le', a.livre_le,
    'motif_echec', case when c.statut = 'en_echec' then a.motif_echec end,
    'colis', coalesce((select jsonb_agg(jsonb_build_object('code_barres', k.code_barres, 'statut', k.statut) order by k.code_barres)
                       from public.colis k where k.commande_id = c.id), '[]'::jsonb)
  )
  from public.commandes c left join public.arrets a on a.id = c.arret_id
  where c.expediteur_id = p_expediteur and c.reference = p_reference
$$;

create function public.annuler_commande(p_expediteur uuid, p_reference text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
  v_statut text;
begin
  select id, statut into v_id, v_statut from public.commandes where expediteur_id = p_expediteur and reference = p_reference;
  if v_id is null then
    return jsonb_build_object('introuvable', true);
  end if;
  if v_statut <> 'a_planifier' then
    return jsonb_build_object('conflit', true, 'statut', v_statut);
  end if;
  update public.commandes set statut = 'annulee', maj_le = now() where id = v_id;
  return jsonb_build_object('conflit', false, 'statut', 'annulee');
end $$;

-- 8. Recherche (console) -------------------------------------------------------------
-- Par référence, code-barres, destinataire ou adresse ; 50 résultats au plus, les plus récents d'abord.
create function public.chercher_commandes(p_texte text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_societe uuid := public.societe_courante();
  v_motif text := '%' || replace(replace(coalesce(trim(p_texte), ''), '%', ''), '_', '') || '%';
begin
  if not public.est_encadrant() then
    raise exception 'accès refusé';
  end if;
  return coalesce((
    select jsonb_agg(ligne order by cree_le desc)
    from (
      select c.cree_le, jsonb_build_object(
        'id', c.id, 'reference', c.reference, 'expediteur', e.nom, 'destinataire', c.destinataire,
        'adresse', trim(concat_ws(' ', c.adresse, c.code_postal, c.ville)), 'statut', c.statut, 'source', c.source,
        'date', coalesce(t.date, c.date_souhaitee), 'tournee', t.nom, 'arret_id', c.arret_id,
        'colis', coalesce((select jsonb_agg(jsonb_build_object('code', k.code_barres, 'statut', k.statut) order by k.code_barres)
                           from public.colis k where k.commande_id = c.id), '[]'::jsonb)
      ) as ligne
      from public.commandes c
      left join public.expediteurs e on e.id = c.expediteur_id
      left join public.arrets a on a.id = c.arret_id
      left join public.tournees t on t.id = a.tournee_id
      where c.societe_id = v_societe
        and (c.reference ilike v_motif or c.destinataire ilike v_motif or c.adresse ilike v_motif
             or exists (select 1 from public.colis k where k.commande_id = c.id and k.code_barres ilike v_motif))
      order by c.cree_le desc
      limit 50
    ) r
  ), '[]'::jsonb);
end $$;

-- Historique d'une commande : ses colis et chaque lecture de leurs étiquettes.
create function public.historique_commande(p_commande uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_societe uuid := public.societe_courante();
begin
  if not public.est_encadrant() then
    raise exception 'accès refusé';
  end if;
  return (
    select jsonb_build_object(
      'scans', coalesce((select jsonb_agg(jsonb_build_object('le', s.horodatage, 'code', s.code, 'etape', s.etape, 'resultat', s.resultat,
                                                              'livreur', l.prenom) order by s.horodatage)
                         from public.scans s join public.colis k on k.id = s.colis_id left join public.livreurs l on l.id = s.livreur_id
                         where k.commande_id = c.id), '[]'::jsonb),
      'tentatives', coalesce((select jsonb_agg(jsonb_build_object('arret_id', a.id, 'date', t.date, 'tournee', t.nom, 'statut', a.statut,
                                                                   'motif_echec', a.motif_echec, 'livre_le', a.livre_le) order by t.date)
                              from public.arrets a join public.tournees t on t.id = a.tournee_id
                              where a.id = c.arret_id or a.id in (
                                with recursive avant(id, depuis) as (
                                  select x.id, x.replanifie_depuis from public.arrets x where x.id = c.arret_id
                                  union all
                                  select y.id, y.replanifie_depuis from public.arrets y join avant on y.id = avant.depuis
                                ) select id from avant)), '[]'::jsonb)
    )
    from public.commandes c where c.id = p_commande and c.societe_id = v_societe
  );
end $$;

-- 9. Droits ------------------------------------------------------------------------------
revoke execute on function public.projeter_colis() from public, anon, authenticated;
revoke execute on function public.suivre_commandes_replanifiees() from public, anon, authenticated;
revoke execute on function public.importer_tournee(jsonb) from public, anon;
revoke execute on function public.scanner_colis(text) from public, anon;
revoke execute on function public.creer_expediteur(text) from public, anon;
revoke execute on function public.creer_cle_api(uuid) from public, anon;
revoke execute on function public.revoquer_cle_api(uuid) from public, anon;
revoke execute on function public.chercher_commandes(text) from public, anon;
revoke execute on function public.historique_commande(uuid) from public, anon;
grant execute on function public.importer_tournee(jsonb), public.scanner_colis(text), public.creer_expediteur(text),
  public.creer_cle_api(uuid), public.revoquer_cle_api(uuid), public.chercher_commandes(text), public.historique_commande(uuid) to authenticated;
-- Réservées au serveur (fonction « commandes ») : jamais appelables depuis une app.
revoke execute on function public.expediteur_par_cle(text) from public, anon, authenticated;
revoke execute on function public.recevoir_commande(uuid, jsonb) from public, anon, authenticated;
revoke execute on function public.etat_commande(uuid, text) from public, anon, authenticated;
revoke execute on function public.annuler_commande(uuid, text) from public, anon, authenticated;
grant execute on function public.expediteur_par_cle(text), public.recevoir_commande(uuid, jsonb),
  public.etat_commande(uuid, text), public.annuler_commande(uuid, text) to service_role;
