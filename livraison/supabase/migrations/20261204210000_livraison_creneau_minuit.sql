-- =============================================================================
-- Correctif : replanifier un arrêt dont le créneau passe minuit (heure locale).
-- Avant : début et fin recalculés séparément au jour cible → fin avant début, refus de la base.
-- Trouvé le 4 déc. 2026 par le test des commandes lancé après 21 h (créneau now() → now() + 3 h).
-- =============================================================================

create or replace function public.replanifier_arret(p_arret uuid, p_tournee uuid) returns uuid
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
         -- Fin = nouveau début + durée d'origine : un créneau qui passe minuit (23 h → 1 h) reste valable.
         ((select t.date from public.tournees t where t.id = p_tournee) + (a.creneau_debut at time zone s.fuseau)::time) at time zone s.fuseau
           + (a.creneau_fin - a.creneau_debut),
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
