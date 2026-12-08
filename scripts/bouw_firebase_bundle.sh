#!/usr/bin/env bash
# fix-20: ook query, where en documentId (P1-dagen vanaf een datum ophalen).
# fix-2: bouwt app/vendor/firebase-13.4.0.js opnieuw (alleen nodig bij een SDK-update).
# Zo laadt de app geen code van een CDN en blijft de CSP strikt.
set -euo pipefail
VERSIE="${1:-13.4.0}"
DOEL="$(cd "$(dirname "$0")/.." && pwd)/app/vendor/firebase-${VERSIE}.js"
TMP="$(mktemp -d)"
cd "$TMP"
npm init -y >/dev/null
npm install --silent "firebase@${VERSIE}" esbuild
cat > entry.js <<'JS'
export { initializeApp } from 'firebase/app';
export { getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged, browserLocalPersistence, setPersistence } from 'firebase/auth';
export { getFirestore, doc, getDoc, getDocs, setDoc, deleteDoc, collection, writeBatch, query, where, documentId } from 'firebase/firestore';
JS
npx esbuild entry.js --bundle --format=esm --minify --target=es2020 --outfile=bundle.js
{ echo "/* fix-20 (query, where, documentId toegevoegd); fix-2: Firebase JS SDK ${VERSIE} (Apache-2.0), gebundeld met esbuild via scripts/bouw_firebase_bundle.sh. Alleen geladen als er een firebase-config is. */"; cat bundle.js; } > "$DOEL"
echo "Klaar: $DOEL"
