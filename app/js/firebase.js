// fix-20: P1-meter. De dongle schrijft standen naar gebruikers/{uid}/p1/{JJJJ-MM-DD} (zie p1.js);
//         p1Dagen() haalt die op vanaf een datum. Alleen lezen: de app schrijft hier nooit.
// fix-10: meerdere adressen. Het eerste adres ("hoofd") gebruikt de bestaande plek hieronder;
//         elk ander adres staat onder gebruikers/{uid}/adressen/{adresId} met dezelfde indeling.
//         De adreslijst staat in gebruikers/{uid}/instellingen/adressen { lijst: [{id, naam}] }.
//         De Firestore-regels hoeven niet te veranderen: alles valt onder gebruikers/{uid}.
// fix-6: meerdere datasets; meta per dataset onder 'datasets'.
// fix-2: cloudopslag in de eigen Firebase van de eigenaar (Firestore + inloggen met Google).
// Wordt alleen geladen als firebase-config.js een configuratie bevat.
// Indeling in Firestore:
//   gebruikers/{uid}                    { datasets: { gas_dagen: {bron, bijgewerkt, jaren}, stroom_dagen: {...} } }
//   gebruikers/{uid}/{dataset}/{jaar}   { rijen: [ {datum, ...}, ... ] }   (dataset = gas_dagen of stroom_dagen)
// Per jaar één document, zodat een document ruim onder de 1 MB-grens van Firestore blijft.

import { DATASETS, HOOFDADRES, schoneAdressen } from './opslag.js';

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
    this.adres = HOOFDADRES;
  }

  kiesAdres(id) {
    if (!/^[a-z0-9]{1,20}$/.test(String(id))) throw new Error('Ongeldig adres.');
    this.adres = id;
  }

  /** Padstukken van het meta-document van een adres. */
  basis(adres = this.adres) {
    return adres === HOOFDADRES ? ['gebruikers', this.uid] : ['gebruikers', this.uid, 'adressen', adres];
  }

  async adressen() {
    const d = await sdk.getDoc(sdk.doc(db, 'gebruikers', this.uid, 'instellingen', 'adressen'));
    return schoneAdressen(d.exists() ? d.data().lijst : null);
  }

  async bewaarAdressen(lijst) {
    await sdk.setDoc(sdk.doc(db, 'gebruikers', this.uid, 'instellingen', 'adressen'), { lijst: schoneAdressen(lijst) });
  }

  async verwijderAdres(id) {
    if (id === HOOFDADRES) throw new Error('Het eerste adres kan niet weg.');
    const vorig = this.adres;
    this.kiesAdres(id);
    try { await this.wis(); } finally { this.adres = vorig; }
    await this.bewaarAdressen((await this.adressen()).filter((a) => a.id !== id));
  }

  meta(gegevens) {
    const m = gegevens || {};
    if (m.datasets && typeof m.datasets === 'object') return m.datasets;
    // indeling van fix-2: alleen gas, meta op het hoogste niveau
    return Array.isArray(m.jaren) ? { gas_dagen: { bron: m.bron, bijgewerkt: m.bijgewerkt, jaren: m.jaren } } : {};
  }

  async laad() {
    const metaDoc = await sdk.getDoc(sdk.doc(db, ...this.basis()));
    if (!metaDoc.exists()) return null;
    const meta = this.meta(metaDoc.data());
    const uit = {};
    for (const naam of DATASETS) {
      if (!meta[naam]) continue;
      const docs = await sdk.getDocs(sdk.collection(db, ...this.basis(), naam));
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
    const metaRef = sdk.doc(db, ...this.basis());
    const vorige = await sdk.getDoc(metaRef);
    const meta = vorige.exists() ? this.meta(vorige.data()) : {};
    const oudeJaren = meta[dataset] && Array.isArray(meta[dataset].jaren) ? meta[dataset].jaren.map(String) : [];

    const batch = sdk.writeBatch(db);
    for (const [jaar, rijen] of perJaar) {
      batch.set(sdk.doc(db, ...this.basis(), dataset, jaar), { rijen });
    }
    for (const jaar of oudeJaren) {
      if (!perJaar.has(jaar)) batch.delete(sdk.doc(db, ...this.basis(), dataset, jaar));
    }
    meta[dataset] = { bron: String(data.bron || '').slice(0, 200), bijgewerkt: new Date().toISOString(), jaren: [...perJaar.keys()] };
    batch.set(metaRef, { datasets: meta });
    await batch.commit();
  }

  async wis() {
    const batch = sdk.writeBatch(db);
    for (const naam of DATASETS) {
      const docs = await sdk.getDocs(sdk.collection(db, ...this.basis(), naam));
      docs.forEach((d) => batch.delete(d.ref));
    }
    batch.delete(sdk.doc(db, ...this.basis()));
    await batch.commit();
  }

  /** fix-20: P1-dagdocumenten vanaf (en met) een datum, t/m optioneel een einddatum. Geeft [{dag, kwartieren}]. */
  async p1Dagen(vanaf, tot = null) {
    const delen = [sdk.where(sdk.documentId(), '>=', String(vanaf))];
    if (tot) delen.push(sdk.where(sdk.documentId(), '<=', String(tot)));
    const docs = await sdk.getDocs(sdk.query(sdk.collection(db, 'gebruikers', this.uid, 'p1'), ...delen));
    const uit = [];
    docs.forEach((d) => { uit.push({ dag: d.id, kwartieren: d.data().kwartieren }); });
    return uit;
  }
}
