-- =============================================================================
-- Mode prestataire : livreurs indépendants (décision F10 du 4 déc. 2026)
--
-- Cadre (spec manager) : la géolocalisation en temps réel, le décompte des kilomètres et un
-- pouvoir de sanction ont suffi à requalifier des indépendants en salariés (Cour de cassation,
-- 28 nov. 2018, Take Eat Easy, n° 17-20.079). Pour un indépendant, le suivi se limite donc à la
-- prestation : l'avancement des livraisons, jamais la personne.
--
--   1. Positions acceptées seulement pendant un trajet vers un client (arrêt « en route ») :
--      elles servent à prévenir le client, rien d'autre. Refusées le reste du temps.
--   2. Le manager ne voit ni sa position (Live) ni son trajet.
--   3. Positions brutes effacées après 1 jour (au lieu de 2 mois).
-- À valider par un avocat en droit social, comme le reste du mode prestataire.
-- =============================================================================

create function public.est_independant(p_livreur uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select statut_emploi = 'independant' from public.livreurs where id = p_livreur), false)
$$;

-- Une position est acceptée d'un salarié pendant sa journée (règles existantes),
-- d'un indépendant seulement s'il roule vers un client.
create function public.position_autorisee(p_livreur uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select not public.est_independant(p_livreur)
      or exists (
        select 1 from public.arrets a join public.tournees t on t.id = a.tournee_id
        where t.livreur_id = p_livreur and a.statut = 'en_route'
      )
$$;

drop policy evenements_insertion_livreur on public.evenements;
create policy evenements_insertion_livreur on public.evenements for insert with check (
  societe_id = public.societe_courante()
  and livreur_id = public.livreur_courant()
  and type in (
    'journee_debut', 'pause', 'reprise', 'journee_fin', 'position', 'arret_depart', 'arret_arrivee',
    'livraison_ok', 'livraison_echec', 'arret_reporte', 'arret_mis_en_attente', 'signalement', 'incident'
  )
  and (type <> 'position' or public.position_autorisee(livreur_id))
);

-- Écran Live : pas de marqueur pour un indépendant. Le serveur (orchestrateur, page de suivi
-- du client) lit toujours la position, pour l'heure d'arrivée annoncée au client.
drop policy positions_live_encadrants on public.positions_live;
create policy positions_live_encadrants on public.positions_live for select using (
  societe_id = public.societe_courante() and public.est_encadrant() and not public.est_independant(livreur_id)
);

-- Trajet du jour : jamais pour un indépendant.
create or replace function public.trajet_livreur(p_livreur uuid, p_date date)
returns table (horodatage timestamptz, lat double precision, lon double precision, precision_m real)
language plpgsql security definer set search_path = public as $$
declare
  v_societe uuid := public.societe_courante();
begin
  if not public.est_encadrant() or not exists (select 1 from public.livreurs where id = p_livreur and societe_id = v_societe) then
    raise exception 'accès refusé';
  end if;
  if public.est_independant(p_livreur) then
    raise exception 'trajet non disponible : prestataire indépendant (suivi limité à la prestation)';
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

-- Purge : positions brutes d'un indépendant après 1 jour ; le reste inchangé.
create or replace function public.purger_donnees() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  n_positions integer;
  n_independants integer;
  n_telephones integer;
  n_suivis integer;
begin
  -- Positions brutes : 2 mois par défaut, jamais plus d'1 an (optimisation de tournées, CNIL).
  delete from public.evenements e
  using public.societes s
  where e.societe_id = s.id and e.type = 'position'
    and e.horodatage_appareil < now() - make_interval(days => least(greatest(coalesce((s.reglages ->> 'conservation_positions_jours')::int, 60), 1), 365));
  get diagnostics n_positions = row_count;

  -- Indépendants : la position ne sert qu'à prévenir le client pendant le trajet.
  delete from public.evenements e
  using public.livreurs l
  where e.livreur_id = l.id and l.statut_emploi = 'independant' and e.type = 'position'
    and e.horodatage_appareil < now() - interval '1 day';
  get diagnostics n_independants = row_count;

  update public.clients set telephone = null where supprimer_telephone_le < current_date and telephone is not null;
  get diagnostics n_telephones = row_count;

  delete from public.suivis where expire_le < now() - interval '30 days';
  get diagnostics n_suivis = row_count;

  delete from public.positions_live where horodatage < now() - interval '12 hours';
  return jsonb_build_object('positions', n_positions + n_independants, 'telephones', n_telephones, 'suivis', n_suivis);
end $$;

-- Appelées dans des règles d'accès : exécutables par les utilisateurs connectés, pas par anon.
revoke execute on function public.est_independant(uuid) from public, anon;
revoke execute on function public.position_autorisee(uuid) from public, anon;
grant execute on function public.est_independant(uuid) to authenticated;
grant execute on function public.position_autorisee(uuid) to authenticated;
revoke execute on function public.purger_donnees() from public, anon, authenticated;
grant execute on function public.purger_donnees() to service_role;
