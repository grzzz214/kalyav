#!/usr/bin/env bash
# Publie la page de suivi client sur le site GitHub Pages du dépôt :
#   https://grzzz214.github.io/kalyav/suivi/   (branche gh-pages, dossier suivi/)
# L'app coach occupe la racine du même site : le script refuse toute modification hors de suivi/.
#
# Usage : livraison/suivi-web/publier-github-pages.sh https://<ref>.supabase.co/functions/v1/suivi [--essai]
#   --essai : prépare le commit et l'affiche, sans rien pousser.
# Ensuite, secret des fonctions Supabase : URL_SUIVI=https://grzzz214.github.io/kalyav/suivi/#
set -euo pipefail

API="${1:-}"
MODE="${2:-}"
SITE="${KALYAV_SITE:-https://grzzz214.github.io/kalyav}"
DISTANT="${KALYAV_DISTANT:-origin}"

# Adresse HTTPS de la fonction « suivi », sans « # », « & » ni paramètres (elle est injectée telle quelle).
if [[ ! "$API" =~ ^https://[A-Za-z0-9.-]+(/[A-Za-z0-9._~-]+)*/suivi$ ]]; then
  echo "Usage : $0 https://<ref>.supabase.co/functions/v1/suivi [--essai]" >&2
  exit 2
fi
if [[ -n "$MODE" && "$MODE" != "--essai" ]]; then
  echo "Option inconnue : $MODE" >&2
  exit 2
fi

ICI="$(cd "$(dirname "$0")" && pwd)"
DEPOT="$(git -C "$ICI" rev-parse --show-toplevel)"
ARBRE="$(mktemp -d)"
nettoyer() {
  git -C "$DEPOT" worktree remove --force "$ARBRE" >/dev/null 2>&1 || rm -rf "$ARBRE"
  git -C "$DEPOT" worktree prune >/dev/null 2>&1 || true
}
trap nettoyer EXIT

git -C "$DEPOT" fetch -q "$DISTANT" gh-pages
git -C "$DEPOT" worktree add -q --detach "$ARBRE" FETCH_HEAD

mkdir -p "$ARBRE/suivi"
cp "$ICI/suivi.css" "$ICI/suivi.js" "$ARBRE/suivi/"
sed "s#https://REF_PROJET.supabase.co/functions/v1/suivi#${API}#" "$ICI/index.html" > "$ARBRE/suivi/index.html"
if ! grep -q "content=\"${API}\"" "$ARBRE/suivi/index.html"; then
  echo "Adresse de l'API non injectée dans index.html" >&2
  exit 1
fi

git -C "$ARBRE" add -A suivi
if git -C "$ARBRE" diff --cached --quiet; then
  echo "Rien à publier : $SITE/suivi/ est déjà à jour."
  exit 0
fi
HORS_SUIVI="$(git -C "$ARBRE" diff --cached --name-only | grep -v '^suivi/' || true)"
if [[ -n "$HORS_SUIVI" ]]; then
  echo "Refus : des fichiers hors de suivi/ changeraient :" >&2
  echo "$HORS_SUIVI" >&2
  exit 1
fi

git -C "$ARBRE" commit -q -m "Page de suivi client (source $(git -C "$DEPOT" rev-parse --short HEAD))"
git -C "$ARBRE" show --stat --format='%h %s' HEAD

if [[ "$MODE" == "--essai" ]]; then
  echo "Essai : rien n'a été poussé."
  exit 0
fi
git -C "$ARBRE" push -q "$DISTANT" HEAD:refs/heads/gh-pages
echo "Publié : $SITE/suivi/ (en ligne après une à deux minutes)."
echo "Secret des fonctions Supabase : URL_SUIVI=$SITE/suivi/#"
