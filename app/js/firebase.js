// fix-6: meerdere datasets; meta per dataset onder 'datasets'.
// fix-2: cloudopslag in de eigen Firebase van de eigenaar (Firestore + inloggen met Google).
// Wordt alleen geladen als firebase-config.js een configuratie bevat.
// Indeling in Firestore:
//   gebruikers/{uid}                    { datasets: { gas_dagen: {bron, bijgewerkt, jaren}, stroom_dagen: {...} } }
//   gebruikers/{uid}/{dataset}/{jaar}   { rijen: [ {datum, ...}, ... ] }   (dataset = gas_dagen of stroom_dagen)
// Per jaar één document, zodat een document ruim onder de 1 MB-grens van Firestore blijft.

import { DATASETS } from './opslag.js';

let sdk = null;
let auth = null;
let db = null;

export async function startFirebase(config) {
  if (sdk) return;
  sdk = await import('../vendor/firebase-13.4.0.js');
  const app = sdk.initializeApp(config);
  auth = sdk.getAuth(app);
  await sdk.setPersistence(auth, sdk.browserLocalPersistence);
  db = sdk.getFirestore(app);
}

export function bijInlogWijziging(terugroep) {
  return sdk.onAuthStateChanged(auth, terugroep);
}

export async function logIn() {
  const provider = new sdk.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  await sdk.signInWithPopup(auth, provider);
}

export async function logUit() {
  await sdk.signOut(auth);
}

export function geenToegang(fout) {
  return fout && (fout.code === 'permission-denied' || /insufficient permissions/i.test(fout.message || ''));
}

export class FirebaseOpslag {
  constructor(gebruiker) {
    this.soort = 'firebase';
    this.uid = gebruiker.uid;
    this.naam = `Cloud (Firebase), ingelogd als ${gebruiker.email || 'onbekend'}`;
  }

  meta(gegevens) {
    const m = gegevens || {};
    if (m.datasets && typeof m.datasets === 'object') return m.datasets;
    // indeling van fix-2: alleen gas, meta op het hoogste niveau
    return Array.isArray(m.jaren) ? { gas_dagen: { bron: m.bron, bijgewerkt: m.bijgewerkt, jaren: m.jaren } } : {};
  }

  async laad() {
    const metaDoc = await sdk.getDoc(sdk.doc(db, 'gebruikers', this.uid));
    if (!metaDoc.exists()) return null;
    const meta = this.meta(metaDoc.data());
    const uit = {};
    for (const naam of DATASETS) {
      if (!meta[naam]) continue;
      const docs = await sdk.getDocs(sdk.collection(db, 'gebruikers', this.uid, naam));
      const rijen = [];
      docs.forEach((d) => { const r = d.data().rijen; if (Array.isArray(r)) rijen.push(...r); });
      rijen.sort((a, b) => String(a.datum).localeCompare(String(b.datum)));
      uit[naam] = { bron: meta[naam].bron || null, bijgewerkt: meta[naam].bijgewerkt || null, rijen };
    }
    return Object.keys(uit).length ? uit : null;
  }

  async bewaar(dataset, data) {
    if (!DATASETS.includes(dataset)) throw new Error(`Onbekende dataset: ${dataset}`);
    const perJaar = new Map();
    for (const r of data.rijen) {
      const jaar = String(r.datum).slice(0, 4);
      if (!perJaar.has(jaar)) perJaar.set(jaar, []);
      perJaar.get(jaar).push(r);
    }
    const metaRef = sdk.doc(db, 'gebruikers', this.uid);
    const vorige = await sdk.getDoc(metaRef);
    const meta = vorige.exists() ? this.meta(vorige.data()) : {};
    const oudeJaren = meta[dataset] && Array.isArray(meta[dataset].jaren) ? meta[dataset].jaren.map(String) : [];

    const batch = sdk.writeBatch(db);
    for (const [jaar, rijen] of perJaar) {
      batch.set(sdk.doc(db, 'gebruikers', this.uid, dataset, jaar), { rijen });
    }
    for (const jaar of oudeJaren) {
      if (!perJaar.has(jaar)) batch.delete(sdk.doc(db, 'gebruikers', this.uid, dataset, jaar));
    }
    meta[dataset] = { bron: String(data.bron || '').slice(0, 200), bijgewerkt: new Date().toISOString(), jaren: [...perJaar.keys()] };
    batch.set(metaRef, { datasets: meta });
    await batch.commit();
  }

  async wis() {
    const batch = sdk.writeBatch(db);
    for (const naam of DATASETS) {
      const docs = await sdk.getDocs(sdk.collection(db, 'gebruikers', this.uid, naam));
      docs.forEach((d) => batch.delete(d.ref));
    }
    batch.delete(sdk.doc(db, 'gebruikers', this.uid));
    await batch.commit();
  }
}
