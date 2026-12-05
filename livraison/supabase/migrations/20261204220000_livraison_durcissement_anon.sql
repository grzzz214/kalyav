-- =============================================================================
-- Suite de l'audit de sécurité Supabase (4 déc. 2026, projet réel).
--
-- Accepté tel quel : les fonctions d'identité (societe_courante, role_courant, livreur_courant,
-- est_encadrant) restent exécutables par un visiteur anonyme. Les règles d'accès les appellent ;
-- pour lui elles renvoient NULL ou faux, donc aucune donnée. Les retirer change seulement
-- « aucune ligne » en erreur (essayé puis annulé : tests RLS en échec, aucun gain).
-- =============================================================================
-- Table de référence de PostGIS exposée par l'API : on retire l'accès si le rôle le permet.
do $$ begin
  execute 'revoke all on table public.spatial_ref_sys from anon, authenticated';
exception when insufficient_privilege then raise notice 'spatial_ref_sys : droits non modifiables (table de PostGIS)';
end $$;
