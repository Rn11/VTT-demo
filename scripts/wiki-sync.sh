#!/usr/bin/env bash
# Spiegelt docs/wiki/*.md und docs/wiki/bilder/ ins GitHub-Wiki-Verzeichnis $1 (geklontes <repo>.wiki.git).
# Relative Links "Seite.md" / "Seite.md#anker" werden zu "Seite" / "Seite#anker".
# Bildpfade "bilder/x.webp" zeigen im Wiki auf raw.githubusercontent.com/wiki/<repo>/bilder/x.webp,
# damit sie auf jeder Seite (auch Home unter /wiki ohne Schrägstrich) gleich aufgelöst werden.
set -euo pipefail
src="$(dirname "$0")/../docs/wiki"
dst="${1:?Ziel-Verzeichnis fehlt}"
repo="${GITHUB_REPOSITORY:-Rn11/VTT-demo}"
raw="https://raw.githubusercontent.com/wiki/${repo}/bilder/"
find "$dst" -maxdepth 1 -name '*.md' -delete
rm -rf "$dst/bilder"
if [ -d "$src/bilder" ]; then cp -r "$src/bilder" "$dst/bilder"; fi
for f in "$src"/*.md; do
  sed -E \
    -e 's/\]\(([A-Za-z0-9_-]+)\.md(#[^)]*)?\)/](\1\2)/g' \
    -e "s#\]\(bilder/#](${raw}#g" \
    -e "s#src=\"bilder/#src=\"${raw}#g" \
    "$f" > "$dst/$(basename "$f")"
done
