-- Tâches planifiées (à exécuter UNE FOIS dans l'éditeur SQL du projet Supabase,
-- après avoir activé les extensions pg_cron et pg_net). Remplacer les deux valeurs
-- entre chevrons ; ne jamais les committer.

-- Purge CNIL chaque nuit à 3 h 17 (heure UTC du serveur).
select cron.schedule('livraison-purge', '17 3 * * *', $$ select public.purger_donnees(); $$);

-- Orchestrateur de la communication client : chaque minute.
select cron.schedule(
  'livraison-orchestrateur',
  '* * * * *',
  $$
  select net.http_post(
    url := 'https://<REF_PROJET>.supabase.co/functions/v1/orchestrateur',
    headers := jsonb_build_object('content-type', 'application/json', 'x-orchestrateur-secret', '<ORCHESTRATEUR_SECRET>'),
    body := '{}'::jsonb
  );
  $$
);
