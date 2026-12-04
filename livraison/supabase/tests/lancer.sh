#!/usr/bin/env bash
# Teste la migration et les règles de sécurité sur une base jetable.
# Prérequis : PostgreSQL 15+ avec PostGIS, accessible via les variables PG* habituelles.
set -euo pipefail
cd "$(dirname "$0")/.."
BASE="livraison_test_$$"
createdb "$BASE"
trap 'dropdb --if-exists "$BASE"' EXIT
psql -v ON_ERROR_STOP=1 -q -d "$BASE" -f tests/shim_supabase.sql
for f in migrations/*.sql; do psql -v ON_ERROR_STOP=1 -q -d "$BASE" -f "$f"; done
psql -v ON_ERROR_STOP=1 -q -d "$BASE" -f tests/rls.sql
psql -v ON_ERROR_STOP=1 -q -d "$BASE" -f tests/phase2.sql
psql -v ON_ERROR_STOP=1 -q -d "$BASE" -f tests/manager.sql
psql -v ON_ERROR_STOP=1 -q -d "$BASE" -f tests/prestataires.sql
psql -v ON_ERROR_STOP=1 -q -d "$BASE" -f tests/commandes.sql
