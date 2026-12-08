#!/usr/bin/env bash
# fix-4: zet bij publicatie een versienummer achter alle eigen CSS/JS-verwijzingen (?v=...),
# zodat browsers na elke publicatie de nieuwe bestanden laden in plaats van oude uit hun cache.
# fix-16: zet ook het fixnummer (bv. fix-15) in de voettekst; zonder derde argument "onbekend".
# fix-19: ook help.html en privacy.html (stylesheet en voettekst).
# Gebruik: scripts/versie_stempel.sh <map> <versie> [fix]   (de workflow doet dit op een kopie bij publicatie)
set -euo pipefail
MAP="$1"
VERSIE="$2"
FIX="${3:-onbekend}"
[[ "$VERSIE" =~ ^[A-Za-z0-9._-]+$ ]] || { echo "Ongeldige versie: $VERSIE" >&2; exit 1; }
[[ "$FIX" =~ ^(fix-[0-9]+|onbekend)$ ]] || { echo "Ongeldig fixnummer: $FIX" >&2; exit 1; }

# index.html: stylesheet, app-module en de zichtbare versie in de voettekst
sed -i -E \
  -e "s#href=\"css/([A-Za-z0-9_.-]+\.css)\"#href=\"css/\1?v=${VERSIE}\"#g" \
  -e "s#src=\"js/([A-Za-z0-9_.-]+\.js)\"#src=\"js/\1?v=${VERSIE}\"#g" \
  -e "s#__VERSIE__#${VERSIE}#g" \
  -e "s#__FIX__#${FIX}#g" \
  "$MAP/index.html" "$MAP/help.html" "$MAP/privacy.html"

# JS-modules: statische en dynamische imports van eigen bestanden
for f in "$MAP"/js/*.js; do
  sed -i -E \
    -e "s#(from '\.{1,2}/[A-Za-z0-9_./-]+\.js)'#\1?v=${VERSIE}'#g" \
    -e "s#(import\('\.{1,2}/[A-Za-z0-9_./-]+\.js)'\)#\1?v=${VERSIE}')#g" \
    "$f"
done
echo "Versie ${VERSIE} (${FIX}) gestempeld in ${MAP}"
