// fix-2: cloudopslag in de eigen Firebase van de eigenaar (Firestore + inloggen met Google).
// Wordt alleen geladen als firebase-config.js een configuratie bevat.
// Indeling in Firestore:
//   gebruikers/{uid}                    { bron, bijgewerkt, jaren: [2023, ...] }
//   gebruikers/{uid}/gas_dagen/{jaar}   { rijen: [ {datum, m3, ...}, ... ] }
// Per jaar één document, zodat een document ruim onder de 1 MB-grens van Firestore blijft.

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

  async laad() {
    const meta = await sdk.getDoc(sdk.doc(db, 'gebruikers', this.uid));
    if (!meta.exists()) return null;
    const docs = await sdk.getDocs(sdk.collection(db, 'gebruikers', this.uid, 'gas_dagen'));
    const rijen = [];
    docs.forEach((d) => { const r = d.data().rijen; if (Array.isArray(r)) rijen.push(...r); });
    rijen.sort((a, b) => String(a.datum).localeCompare(String(b.datum)));
    const m = meta.data();
    return { gas_dagen: { bron: m.bron || null, bijgewerkt: m.bijgewerkt || null, rijen } };
  }

  async bewaar(dataset, data) {
    if (dataset !== 'gas_dagen') throw new Error(`Onbekende dataset: ${dataset}`);
    const perJaar = new Map();
    for (const r of data.rijen) {
      const jaar = String(r.datum).slice(0, 4);
      if (!perJaar.has(jaar)) perJaar.set(jaar, []);
      perJaar.get(jaar).push(r);
    }
    const metaRef = sdk.doc(db, 'gebruikers', this.uid);
    const vorige = await sdk.getDoc(metaRef);
    const oudeJaren = vorige.exists() && Array.isArray(vorige.data().jaren) ? vorige.data().jaren.map(String) : [];

    const batch = sdk.writeBatch(db);
    for (const [jaar, rijen] of perJaar) {
      batch.set(sdk.doc(db, 'gebruikers', this.uid, 'gas_dagen', jaar), { rijen });
    }
    for (const jaar of oudeJaren) {
      if (!perJaar.has(jaar)) batch.delete(sdk.doc(db, 'gebruikers', this.uid, 'gas_dagen', jaar));
    }
    batch.set(metaRef, {
      bron: String(data.bron || '').slice(0, 200),
      bijgewerkt: new Date().toISOString(),
      jaren: [...perJaar.keys()],
    });
    await batch.commit();
  }

  async wis() {
    const metaRef = sdk.doc(db, 'gebruikers', this.uid);
    const docs = await sdk.getDocs(sdk.collection(db, 'gebruikers', this.uid, 'gas_dagen'));
    const batch = sdk.writeBatch(db);
    docs.forEach((d) => batch.delete(d.ref));
    batch.delete(metaRef);
    await batch.commit();
  }
}
