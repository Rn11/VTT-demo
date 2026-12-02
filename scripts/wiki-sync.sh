#!/usr/bin/env bash
# Spiegelt docs/wiki/*.md ins GitHub-Wiki-Verzeichnis $1 (geklontes <repo>.wiki.git).
# Relative Links "Seite.md" / "Seite.md#anker" werden zu "Seite" / "Seite#anker".
set -euo pipefail
src="$(dirname "$0")/../docs/wiki"
dst="${1:?Ziel-Verzeichnis fehlt}"
find "$dst" -maxdepth 1 -name '*.md' -delete
for f in "$src"/*.md; do
  sed -E 's/\]\(([A-Za-z0-9_-]+)\.md(#[^)]*)?\)/](\1\2)/g' "$f" > "$dst/$(basename "$f")"
done
