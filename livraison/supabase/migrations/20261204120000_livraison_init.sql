-- =============================================================================
-- Kalyav Livraison : schéma initial (Supabase / PostgreSQL 15+ avec PostGIS)
--
-- Principes (specs livreur + manager v0.1) :
--  * Étanchéité entre sociétés imposée PAR LA BASE (RLS), pas par l'interface.
--  * Journal d'événements en ajout seul : source unique des indicateurs.
--  * Minimisation CNIL : jamais de vitesse, position seulement sur les événements
--    qui en ont besoin, trace brute non lisible par le manager hors fonction journalisée,
--    purge automatique des positions après 2 mois (réglable, 1 an maximum).
-- =============================================================================

create extension if not exists postgis;

-- -----------------------------------------------------------------------------
-- Référentiel
-- -----------------------------------------------------------------------------

create table public.societes (
  id uuid primary key default gen_random_uuid(),
  nom text not null,
  fuseau text not null default 'Europe/Paris',
  lien_confidentialite text,
  -- Plages d'appel, seuils d'alerte, budget télécom, durées de conservation…
  reglages jsonb not null default '{}'::jsonb,
  cree_le timestamptz not null default now()
);

create table public.depots (
  id uuid primary key default gen_random_uuid(),
  societe_id uuid not null references public.societes (id) on delete cascade,
  nom text not null,
  lat double precision not null check (lat between -90 and 90),
  lon double precision not null check (lon between -180 and 180),
  geo geography (point, 4326) generated always as (st_setsrid(st_makepoint(lon, lat), 4326)::geography) stored
);

create type public.role_utilisateur as enum ('admin', 'manager', 'livreur', 'support');

create table public.livreurs (
  id uuid primary key default gen_random_uuid(),
  societe_id uuid not null references public.societes (id) on delete cascade,
  prenom text not null,
  nom text not null,
  depot_id uuid references public.depots (id) on delete set null,
  -- DÉCIDÉ (4 déc. 2026) : livreurs salariés. « independant » réservé à un futur mode prestataire.
  statut_emploi text not null default 'salarie' check (statut_emploi in ('salarie', 'independant')),
  actif boolean not null default true,
  cree_le timestamptz not null default now()
);

create table public.profils (
  id uuid primary key references auth.users (id) on delete cascade,
  societe_id uuid not null references public.societes (id) on delete cascade,
  role public.role_utilisateur not null,
  livreur_id uuid unique references public.livreurs (id) on delete cascade,
  constraint livreur_coherent check ((role = 'livreur') = (livreur_id is not null))
);

-- Code d'activation à usage unique (on ne stocke que son empreinte).
create table public.codes_activation (
  empreinte text primary key,
  livreur_id uuid not null references public.livreurs (id) on delete cascade,
  societe_id uuid not null references public.societes (id) on delete cascade,
  expire_le timestamptz not null,
  utilise_le timestamptz
);

create table public.vehicules (
  id uuid primary key default gen_random_uuid(),
  societe_id uuid not null references public.societes (id) on delete cascade,
  nom text not null,
  immatriculation text not null,
  hauteur_m numeric(4, 2) not null check (hauteur_m > 0),
  ptac_kg integer not null check (ptac_kg > 0),
  longueur_m numeric(4, 2) not null check (longueur_m > 0),
  app_navigation text not null default 'waze' check (app_navigation in ('waze', 'google_maps', 'sygic_truck', 'tomtom_go')),
  actif boolean not null default true
);

-- Le téléphone du client n'est JAMAIS lisible par un livreur (numéros masqués).
create table public.clients (
  id uuid primary key default gen_random_uuid(),
  societe_id uuid not null references public.societes (id) on delete cascade,
  nom text not null,
  telephone text,
  sms_seulement boolean not null default false,
  -- RGPD : numéro effacé après cette date (délai à fixer par la société).
  supprimer_telephone_le date
);

create table public.tournees (
  id uuid primary key default gen_random_uuid(),
  societe_id uuid not null references public.societes (id) on delete cascade,
  depot_id uuid not null references public.depots (id),
  livreur_id uuid references public.livreurs (id) on delete set null,
  vehicule_id uuid references public.vehicules (id) on delete set null,
  date date not null,
  statut text not null default 'brouillon' check (statut in ('brouillon', 'publiee', 'en_cours', 'terminee')),
  publiee_le timestamptz
);
create index tournees_livreur_date on public.tournees (livreur_id, date);

create table public.arrets (
  id uuid primary key default gen_random_uuid(),
  societe_id uuid not null references public.societes (id) on delete cascade,
  tournee_id uuid not null references public.tournees (id) on delete cascade,
  ordre integer not null check (ordre > 0),
  adresse text not null,
  ville text not null,
  lat double precision not null check (lat between -90 and 90),
  lon double precision not null check (lon between -180 and 180),
  geo geography (point, 4326) generated always as (st_setsrid(st_makepoint(lon, lat), 4326)::geography) stored,
  creneau_debut timestamptz not null,
  creneau_fin timestamptz not null check (creneau_fin > creneau_debut),
  attributs text[] not null default '{}' check (attributs <@ array['lourd', 'fragile', 'signature', 'paiement', 'digicode', 'chien']),
  acces jsonb not null default '{}'::jsonb,
  client_id uuid references public.clients (id) on delete set null,
  -- Nom affiché au livreur (« Mme Leroy ») : pas de téléphone ici.
  client_nom text not null,
  sms_seulement boolean not null default false,
  colis jsonb not null default '{"nombre": 1, "poidsKg": null, "references": []}'::jsonb,
  preuve_exigee text not null default 'photo' check (preuve_exigee in ('photo', 'signature', 'code', 'scan')),
  photo_depot_url text,
  -- Tenus à jour par le journal d'événements (déclencheur plus bas).
  statut text not null default 'a_faire' check (statut in ('a_faire', 'en_route', 'sur_place', 'livre', 'echec', 'reporte')),
  livre_le timestamptz,
  motif_echec text,
  constraint ordre_unique unique (tournee_id, ordre) deferrable initially deferred
);
create index arrets_tournee on public.arrets (tournee_id);

-- -----------------------------------------------------------------------------
-- Journal d'événements (enveloppe commune, supabase/functions/_shared/contract.ts)
-- -----------------------------------------------------------------------------

create table public.evenements (
  id uuid primary key,
  societe_id uuid not null references public.societes (id) on delete cascade,
  type text not null check (
    type in (
      'journee_debut', 'pause', 'reprise', 'journee_fin', 'position', 'arret_depart', 'client_notifie', 'client_reponse',
      'consigne_client', 'arret_arrivee', 'livraison_ok', 'livraison_echec', 'arret_reporte', 'signalement', 'incident'
    )
  ),
  livreur_id uuid not null references public.livreurs (id) on delete cascade,
  tournee_id uuid references public.tournees (id) on delete set null,
  arret_id uuid references public.arrets (id) on delete set null,
  horodatage_appareil timestamptz not null,
  horodatage_serveur timestamptz not null default now(),
  lat double precision,
  lon double precision,
  precision_m real check (precision_m is null or precision_m >= 0),
  geo geography (point, 4326) generated always as (
    case when lat is null or lon is null then null else st_setsrid(st_makepoint(lon, lat), 4326)::geography end
  ) stored,
  donnees jsonb not null default '{}'::jsonb,
  -- « Heure qui fait foi : celle du téléphone, contrôlée par l'heure du serveur. »
  horloge_suspecte boolean generated always as (horodatage_appareil - horodatage_serveur > interval '5 minutes') stored,
  -- La vitesse ne remonte jamais (CNIL), à aucune profondeur des données.
  constraint pas_de_vitesse check (donnees::text !~* '"(vitesse|vitesse_kmh|vitesse_ms|speed|depassement|limite_vitesse)"\s*:'),
  -- Minimisation : position seulement sur les événements qui en ont besoin.
  constraint position_minimisee check (
    (lat is null) = (lon is null)
    and (lat is null or type in ('position', 'arret_depart', 'arret_arrivee', 'livraison_ok', 'livraison_echec', 'arret_reporte', 'signalement', 'incident'))
  ),
  constraint position_bornes check (lat is null or (lat between -90 and 90 and lon between -180 and 180)),
  constraint position_exigee check (type <> 'position' or lat is not null)
);
create index evenements_livreur_serveur on public.evenements (livreur_id, horodatage_serveur);
create index evenements_tournee_type on public.evenements (tournee_id, type);
create index evenements_arret on public.evenements (arret_id);
create index evenements_positions_purge on public.evenements (horodatage_appareil) where type = 'position';
create index evenements_etat_journee on public.evenements (livreur_id, horodatage_appareil desc)
  where type in ('journee_debut', 'pause', 'reprise', 'journee_fin');

-- Dernière position connue (écran Live). Effacée en pause et en fin de journée.
create table public.positions_live (
  livreur_id uuid primary key references public.livreurs (id) on delete cascade,
  societe_id uuid not null references public.societes (id) on delete cascade,
  tournee_id uuid references public.tournees (id) on delete set null,
  lat double precision not null,
  lon double precision not null,
  precision_m real,
  horodatage timestamptz not null
);

-- -----------------------------------------------------------------------------
-- Communication client (serveur uniquement)
-- -----------------------------------------------------------------------------

create table public.suivis (
  slug text primary key check (slug ~ '^[0-9A-Za-z]{12}$'),
  arret_id uuid not null unique references public.arrets (id) on delete cascade,
  societe_id uuid not null references public.societes (id) on delete cascade,
  cree_le timestamptz not null default now(),
  -- Le lien expire à la livraison (ou à l'échec / au report).
  expire_le timestamptz
);

-- État du moteur de règles (EtatCommunication de _shared/communication.ts), par arrêt.
create table public.etats_communication (
  arret_id uuid primary key references public.arrets (id) on delete cascade,
  societe_id uuid not null references public.societes (id) on delete cascade,
  etat jsonb not null,
  eta timestamptz,
  maj_le timestamptz not null default now()
);

create table public.communications (
  id uuid primary key default gen_random_uuid(),
  societe_id uuid not null references public.societes (id) on delete cascade,
  tournee_id uuid references public.tournees (id) on delete set null,
  arret_id uuid references public.arrets (id) on delete set null,
  canal text not null check (canal in ('sms', 'appel')),
  motif text not null check (motif in ('depart', 'cinq_minutes', 'relance', 'retard')),
  segments integer not null default 1,
  cout_eur numeric(8, 4) not null default 0,
  fournisseur text not null,
  id_fournisseur text,
  cree_le timestamptz not null default now()
);
create index communications_tournee on public.communications (tournee_id);

-- Qui a consulté la position ou l'historique d'un livreur, et quand (protection CNIL / litiges).
create table public.journal_acces (
  id bigint generated always as identity primary key,
  societe_id uuid not null references public.societes (id) on delete cascade,
  utilisateur_id uuid not null,
  objet text not null,
  objet_id uuid,
  detail jsonb not null default '{}'::jsonb,
  le timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- Identité de l'appelant (utilisées par les règles RLS)
-- -----------------------------------------------------------------------------

create function public.societe_courante() returns uuid
language sql stable security definer set search_path = public as $$
  select societe_id from public.profils where id = auth.uid()
$$;

create function public.role_courant() returns public.role_utilisateur
language sql stable security definer set search_path = public as $$
  select role from public.profils where id = auth.uid()
$$;

create function public.livreur_courant() returns uuid
language sql stable security definer set search_path = public as $$
  select livreur_id from public.profils where id = auth.uid()
$$;

create function public.est_encadrant() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role in ('admin', 'manager') from public.profils where id = auth.uid()), false)
$$;

-- -----------------------------------------------------------------------------
-- Sécurité au niveau des lignes
-- -----------------------------------------------------------------------------

alter table public.societes enable row level security;
alter table public.depots enable row level security;
alter table public.livreurs enable row level security;
alter table public.profils enable row level security;
alter table public.codes_activation enable row level security;
alter table public.vehicules enable row level security;
alter table public.clients enable row level security;
alter table public.tournees enable row level security;
alter table public.arrets enable row level security;
alter table public.evenements enable row level security;
alter table public.positions_live enable row level security;
alter table public.suivis enable row level security;
alter table public.etats_communication enable row level security;
alter table public.communications enable row level security;
alter table public.journal_acces enable row level security;
-- suivis, etats_communication, codes_activation : aucune règle = accès réservé au service (fonctions serveur).

create policy societe_lecture on public.societes for select using (id = public.societe_courante());
create policy societe_admin on public.societes for update using (id = public.societe_courante() and public.role_courant() = 'admin');

create policy depots_lecture on public.depots for select using (societe_id = public.societe_courante());
create policy depots_ecriture on public.depots for all using (societe_id = public.societe_courante() and public.est_encadrant())
  with check (societe_id = public.societe_courante() and public.est_encadrant());

create policy vehicules_lecture on public.vehicules for select using (societe_id = public.societe_courante());
create policy vehicules_ecriture on public.vehicules for all using (societe_id = public.societe_courante() and public.est_encadrant())
  with check (societe_id = public.societe_courante() and public.est_encadrant());

create policy livreurs_lecture on public.livreurs for select
  using (societe_id = public.societe_courante() and (public.est_encadrant() or id = public.livreur_courant()));
create policy livreurs_ecriture on public.livreurs for all using (societe_id = public.societe_courante() and public.est_encadrant())
  with check (societe_id = public.societe_courante() and public.est_encadrant());

create policy profils_lecture on public.profils for select
  using (id = auth.uid() or (societe_id = public.societe_courante() and public.role_courant() = 'admin'));

create policy clients_encadrants on public.clients for all using (societe_id = public.societe_courante() and public.est_encadrant())
  with check (societe_id = public.societe_courante() and public.est_encadrant());

create policy tournees_lecture on public.tournees for select using (
  societe_id = public.societe_courante()
  and (public.est_encadrant() or (livreur_id = public.livreur_courant() and statut in ('publiee', 'en_cours', 'terminee')))
);
create policy tournees_ecriture on public.tournees for all using (societe_id = public.societe_courante() and public.est_encadrant())
  with check (societe_id = public.societe_courante() and public.est_encadrant());

create policy arrets_lecture on public.arrets for select using (
  societe_id = public.societe_courante()
  and (
    public.est_encadrant()
    or exists (
      select 1 from public.tournees t
      where t.id = arrets.tournee_id and t.livreur_id = public.livreur_courant() and t.statut in ('publiee', 'en_cours', 'terminee')
    )
  )
);
create policy arrets_ecriture on public.arrets for all using (societe_id = public.societe_courante() and public.est_encadrant())
  with check (societe_id = public.societe_courante() and public.est_encadrant());

-- Le livreur n'écrit QUE ses propres événements, et seulement les types émis par le téléphone.
create policy evenements_insertion_livreur on public.evenements for insert with check (
  societe_id = public.societe_courante()
  and livreur_id = public.livreur_courant()
  and type in (
    'journee_debut', 'pause', 'reprise', 'journee_fin', 'position', 'arret_depart', 'arret_arrivee',
    'livraison_ok', 'livraison_echec', 'arret_reporte', 'signalement', 'incident'
  )
);
-- Le livreur relit seulement les messages du serveur qui le concernent.
create policy evenements_lecture_livreur on public.evenements for select using (
  livreur_id = public.livreur_courant() and type in ('client_notifie', 'client_reponse', 'consigne_client')
);
-- Le manager lit le journal de sa société SAUF la trace brute de positions (fonction journalisée trajet_livreur).
create policy evenements_lecture_encadrant on public.evenements for select using (
  societe_id = public.societe_courante() and public.est_encadrant() and type <> 'position'
);
-- Ni mise à jour ni suppression : journal en ajout seul (la purge passe par purger_donnees()).

create policy positions_live_encadrants on public.positions_live for select using (societe_id = public.societe_courante() and public.est_encadrant());
create policy communications_encadrants on public.communications for select using (societe_id = public.societe_courante() and public.est_encadrant());
create policy journal_acces_admin on public.journal_acces for select using (societe_id = public.societe_courante() and public.role_courant() = 'admin');

-- -----------------------------------------------------------------------------
-- Insertion idempotente des lots envoyés par le téléphone
-- -----------------------------------------------------------------------------

create function public.completer_evenement() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- La société vient du profil de l'appelant, jamais du téléphone.
  if new.societe_id is null then
    new.societe_id := public.societe_courante();
  end if;
  new.horodatage_serveur := now();
  return new;
end $$;

create trigger evenements_completer before insert on public.evenements
  for each row execute function public.completer_evenement();

-- Un lot de 200 événements au plus ; rejet ligne par ligne (un événement invalide
-- ne bloque pas les autres) ; un renvoi après coupure ne crée pas de doublon
-- (clé primaire = id généré sur le téléphone).
create function public.inserer_evenements(evenements jsonb) returns jsonb
language plpgsql security invoker set search_path = public as $$
declare
  ev jsonb;
  acceptes uuid[] := '{}';
  rejetes jsonb := '[]'::jsonb;
  v_id uuid;
begin
  if jsonb_typeof(evenements) <> 'array' then
    raise exception 'un tableau d''événements est attendu';
  end if;
  if jsonb_array_length(evenements) > 200 then
    raise exception 'lot trop volumineux (200 événements au plus)';
  end if;
  for ev in select value from jsonb_array_elements(evenements) loop
    begin
      v_id := (ev ->> 'id')::uuid;
      insert into public.evenements (id, type, livreur_id, tournee_id, arret_id, horodatage_appareil, lat, lon, precision_m, donnees)
      values (
        v_id,
        ev ->> 'type',
        (ev ->> 'livreur_id')::uuid,
        nullif(ev ->> 'tournee_id', '')::uuid,
        nullif(ev ->> 'arret_id', '')::uuid,
        (ev ->> 'horodatage_appareil')::timestamptz,
        (ev -> 'position' ->> 'lat')::double precision,
        (ev -> 'position' ->> 'lon')::double precision,
        (ev -> 'position' ->> 'precision_m')::real,
        coalesce(ev -> 'donnees', '{}'::jsonb)
      );
      acceptes := acceptes || v_id;
    exception
      -- Déjà reçu (renvoi après coupure) : accepté. Pas de « on conflict » ici :
      -- il exigerait que le livreur puisse relire son journal, ce que la RLS interdit.
      when unique_violation then
        acceptes := acceptes || v_id;
      when others then
        rejetes := rejetes || jsonb_build_object('id', ev ->> 'id', 'raison', sqlerrm);
    end;
  end loop;
  return jsonb_build_object('acceptes', to_jsonb(acceptes), 'rejetes', rejetes);
end $$;

-- -----------------------------------------------------------------------------
-- Projections tenues à jour par le journal
-- -----------------------------------------------------------------------------

create function public.projeter_evenement() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_etat text;
  v_etat_le timestamptz;
begin
  case new.type
    when 'position' then
      -- Hors réseau, des positions anciennes peuvent arriver APRÈS une pause : elles ne doivent
      -- jamais faire réapparaître le marqueur. On n'affiche que si le dernier changement d'état
      -- connu (heure du téléphone) est un début de journée ou une reprise, antérieur à cette position.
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
      -- En pause, le marqueur disparaît de l'écran Live.
      delete from public.positions_live where livreur_id = new.livreur_id;
      if new.type = 'journee_fin' and new.tournee_id is not null then
        update public.tournees set statut = 'terminee' where id = new.tournee_id and statut <> 'terminee';
      end if;
    when 'journee_debut' then
      if new.tournee_id is not null then
        update public.tournees set statut = 'en_cours' where id = new.tournee_id and statut = 'publiee';
      end if;
    when 'arret_depart' then
      update public.arrets set statut = 'en_route' where id = new.arret_id and statut = 'a_faire';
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

create trigger evenements_projeter after insert on public.evenements
  for each row execute function public.projeter_evenement();

-- -----------------------------------------------------------------------------
-- Trace d'une journée : seule porte d'accès à la trace brute, et journalisée
-- -----------------------------------------------------------------------------

create function public.trajet_livreur(p_livreur uuid, p_date date)
returns table (horodatage timestamptz, lat double precision, lon double precision, precision_m real)
language plpgsql security definer set search_path = public as $$
declare
  v_societe uuid := public.societe_courante();
begin
  if not public.est_encadrant() or not exists (select 1 from public.livreurs where id = p_livreur and societe_id = v_societe) then
    raise exception 'accès refusé';
  end if;
  insert into public.journal_acces (societe_id, utilisateur_id, objet, objet_id, detail)
  values (v_societe, auth.uid(), 'trajet_livreur', p_livreur, jsonb_build_object('date', p_date));
  return query
    select e.horodatage_appareil, e.lat, e.lon, e.precision_m
    from public.evenements e
    join public.societes s on s.id = e.societe_id
    where e.livreur_id = p_livreur and e.type = 'position'
      and (e.horodatage_appareil at time zone s.fuseau)::date = p_date
    order by e.horodatage_appareil;
end $$;

-- -----------------------------------------------------------------------------
-- Purge (à planifier chaque nuit, voir supabase/planification.sql)
-- -----------------------------------------------------------------------------

create function public.purger_donnees() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  n_positions integer;
  n_telephones integer;
  n_suivis integer;
begin
  -- Positions brutes : 2 mois par défaut, jamais plus d'1 an (optimisation de tournées, CNIL).
  delete from public.evenements e
  using public.societes s
  where e.societe_id = s.id and e.type = 'position'
    and e.horodatage_appareil < now() - make_interval(days => least(greatest(coalesce((s.reglages ->> 'conservation_positions_jours')::int, 60), 1), 365));
  get diagnostics n_positions = row_count;

  update public.clients set telephone = null where supprimer_telephone_le < current_date and telephone is not null;
  get diagnostics n_telephones = row_count;

  delete from public.suivis where expire_le < now() - interval '30 days';
  get diagnostics n_suivis = row_count;

  delete from public.positions_live where horodatage < now() - interval '12 hours';
  return jsonb_build_object('positions', n_positions, 'telephones', n_telephones, 'suivis', n_suivis);
end $$;

-- -----------------------------------------------------------------------------
-- Indicateurs (spec manager) : calculés depuis le journal, recalculables.
-- security_invoker : les règles RLS de l'appelant s'appliquent.
-- -----------------------------------------------------------------------------

create view public.v_indicateurs_tournee with (security_invoker = true) as
with comm as (
  select tournee_id, sum(cout_eur) as cout_eur, count(*) as messages
  from public.communications group by tournee_id
)
select
  t.id as tournee_id,
  t.societe_id,
  t.date,
  t.livreur_id,
  count(a.id) as arrets_prevus,
  count(a.id) filter (where a.statut = 'livre') as livres,
  count(a.id) filter (where a.statut = 'echec') as echecs,
  count(a.id) filter (where a.statut = 'reporte') as reportes,
  -- Réussite au premier passage (indicateur phare)
  round(100.0 * count(a.id) filter (where a.statut = 'livre') / nullif(count(a.id), 0), 1) as reussite_premier_passage_pct,
  -- Ponctualité : livrés dans le créneau promis ÷ livrés
  round(100.0 * count(a.id) filter (where a.statut = 'livre' and a.livre_le between a.creneau_debut and a.creneau_fin)
    / nullif(count(a.id) filter (where a.statut = 'livre'), 0), 1) as ponctualite_pct,
  -- Absences évitées : reportés avant le trajet ÷ (reportés + échecs pour absence)
  round(100.0 * count(a.id) filter (where a.statut = 'reporte')
    / nullif(count(a.id) filter (where a.statut = 'reporte' or (a.statut = 'echec' and a.motif_echec = 'absent')), 0), 1) as absences_evitees_pct,
  -- Coût de communication par arrêt
  round(coalesce(max(comm.cout_eur), 0) / nullif(count(a.id), 0), 4) as cout_communication_par_arret_eur
from public.tournees t
left join public.arrets a on a.tournee_id = t.id
left join comm on comm.tournee_id = t.id
group by t.id;

-- -----------------------------------------------------------------------------
-- Activation des téléphones (code à usage unique donné par le manager)
-- -----------------------------------------------------------------------------

-- 10 caractères hexadécimaux (2^40 possibilités), valable 24 h, usage unique.
-- On ne stocke que l'empreinte SHA-256 ; le code en clair n'est montré qu'une fois.
create function public.creer_code_activation(p_livreur uuid) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_societe uuid := public.societe_courante();
  v_code text;
begin
  if not public.est_encadrant() or not exists (select 1 from public.livreurs where id = p_livreur and societe_id = v_societe) then
    raise exception 'accès refusé';
  end if;
  v_code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));
  delete from public.codes_activation where livreur_id = p_livreur and utilise_le is null;
  insert into public.codes_activation (empreinte, livreur_id, societe_id, expire_le)
  values (encode(sha256(convert_to(v_code, 'UTF8')), 'hex'), p_livreur, v_societe, now() + interval '24 hours');
  insert into public.journal_acces (societe_id, utilisateur_id, objet, objet_id)
  values (v_societe, auth.uid(), 'code_activation', p_livreur);
  return substr(v_code, 1, 5) || '-' || substr(v_code, 6, 5);
end $$;

-- -----------------------------------------------------------------------------
-- Bail : un seul orchestrateur à la fois (pas de double SMS si deux exécutions se chevauchent)
-- -----------------------------------------------------------------------------

create table public.baux (
  nom text primary key,
  pris_le timestamptz not null
);
alter table public.baux enable row level security;

create function public.prendre_bail(p_nom text, p_duree interval) returns boolean
language sql security definer set search_path = public as $$
  insert into public.baux (nom, pris_le) values (p_nom, now())
  on conflict (nom) do update set pris_le = now() where baux.pris_le < now() - p_duree
  returning true
$$;

-- -----------------------------------------------------------------------------
-- Droits d'exécution : PostgreSQL rend toute fonction exécutable par tous par défaut.
-- Les fonctions de service sont réservées au rôle service (fonctions serveur, tâches planifiées).
-- -----------------------------------------------------------------------------

revoke execute on function public.purger_donnees() from public, anon, authenticated;
revoke execute on function public.prendre_bail(text, interval) from public, anon, authenticated;
revoke execute on function public.completer_evenement() from public, anon, authenticated;
revoke execute on function public.projeter_evenement() from public, anon, authenticated;
revoke execute on function public.inserer_evenements(jsonb) from public, anon;
revoke execute on function public.trajet_livreur(uuid, date) from public, anon;
revoke execute on function public.creer_code_activation(uuid) from public, anon;
grant execute on function public.purger_donnees() to service_role;
grant execute on function public.prendre_bail(text, interval) to service_role;
