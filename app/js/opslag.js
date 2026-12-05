// fix-1: opslaglaag. De rest van de app praat alleen met deze interface.
// fix-2: lokale opslag in IndexedDB (in plaats van localStorage) en cloudopslag in de eigen
//        Firebase van de eigenaar (zie firebase.js en docs/ontwerp.md, "Opslag").
//
// Interface (alle methodes async):
//   laad()                 -> { gas_dagen: {bron, bijgewerkt, rijen[]} } of null
//   bewaar(dataset, data)  -> void
//   wis()                  -> void
//
// Backup: exporteerBackup()/leesBackup() werken op elk opslagtype; het bestand is
// gewone JSON die de gebruiker zelf bewaart. Zo zet je ook data over van lokaal naar Firebase.

import { controleerRijen } from './data.js';

const DB_NAAM = 'mijnenergie';
const DB_VERSIE = 1;
const STORE = 'datasets';
const OUDE_SLEUTEL = 'mijnenergie.v1'; // localStorage uit fix-1
export const BACKUP_FORMAAT = 'mijnenergie-backup';
export const BACKUP_VERSIE = 1;
const MAX_BACKUP_BYTES = 20 * 1024 * 1024;

function openDb() {
  return new Promise((ok, fout) => {
    if (!('indexedDB' in window)) { fout(new Error('Deze browser ondersteunt geen lokale database.')); return; }
    const verzoek = indexedDB.open(DB_NAAM, DB_VERSIE);
    verzoek.onupgradeneeded = () => {
      const db = verzoek.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    verzoek.onsuccess = () => ok(verzoek.result);
    verzoek.onerror = () => fout(verzoek.error || new Error('Lokale database openen mislukt.'));
  });
}

function transactie(db, modus, werk) {
  return new Promise((ok, fout) => {
    const tx = db.transaction(STORE, modus);
    const store = tx.objectStore(STORE);
    let resultaat;
    Promise.resolve(werk(store)).then((r) => { resultaat = r; });
    tx.oncomplete = () => ok(resultaat);
    tx.onerror = () => fout(tx.error || new Error('Lokale database: bewerking mislukt.'));
    tx.onabort = () => fout(tx.error || new Error('Lokale database: bewerking afgebroken (opslag vol?).'));
  });
}

const verzoekAlsBelofte = (verzoek) => new Promise((ok, fout) => {
  verzoek.onsuccess = () => ok(verzoek.result);
  verzoek.onerror = () => fout(verzoek.error);
});

/** Lokaal: alles staat in een database in de browser (IndexedDB) op dit apparaat. */
export class LokaleOpslag {
  constructor() {
    this.soort = 'lokaal';
    this.naam = 'Lokaal, alleen in deze browser op dit apparaat';
    this.db = null;
  }

  async verbind() {
    if (!this.db) {
      this.db = await openDb();
      await this.migreerUitLocalStorage();
    }
    return this.db;
  }

  /** Eenmalig: data uit fix-1 (localStorage) overzetten naar IndexedDB. */
  async migreerUitLocalStorage() {
    let ruw = null;
    try { ruw = localStorage.getItem(OUDE_SLEUTEL); } catch { return; }
    if (!ruw) return;
    try {
      const oud = JSON.parse(ruw);
      if (oud && oud.gas_dagen && Array.isArray(oud.gas_dagen.rijen)) {
        await transactie(this.db, 'readwrite', (s) => s.put(oud.gas_dagen, 'gas_dagen'));
      }
      localStorage.removeItem(OUDE_SLEUTEL);
    } catch { /* oude data onleesbaar: laten staan, niet crashen */ }
  }

  async laad() {
    const db = await this.verbind();
    const gas = await transactie(db, 'readonly', (s) => verzoekAlsBelofte(s.get('gas_dagen')));
    return gas ? { gas_dagen: gas } : null;
  }

  async bewaar(dataset, data) {
    const db = await this.verbind();
    await transactie(db, 'readwrite', (s) => s.put({ ...data, bijgewerkt: new Date().toISOString() }, dataset));
  }

  async wis() {
    const db = await this.verbind();
    await transactie(db, 'readwrite', (s) => s.clear());
  }
}

/** Maakt een backupbestand (Blob) van alles wat in de opslag staat. */
export async function exporteerBackup(opslag) {
  const inhoud = (await opslag.laad()) || {};
  const backup = {
    formaat: BACKUP_FORMAAT,
    versie: BACKUP_VERSIE,
    gemaakt: new Date().toISOString(),
    datasets: inhoud,
  };
  return new Blob([JSON.stringify(backup)], { type: 'application/json' });
}

/** Leest en controleert een backupbestand. Geeft de datasets terug; schrijft nog niets weg. */
export async function leesBackup(bestand) {
  if (bestand.size > MAX_BACKUP_BYTES) throw new Error('Backupbestand is groter dan 20 MB.');
  let backup;
  try {
    backup = JSON.parse(await bestand.text());
  } catch {
    throw new Error('Dit is geen geldig backupbestand (geen JSON).');
  }
  if (!backup || backup.formaat !== BACKUP_FORMAAT) throw new Error('Dit is geen MijnEnergie-backup.');
  if (backup.versie > BACKUP_VERSIE) throw new Error('Deze backup komt uit een nieuwere versie van de app.');
  const gas = backup.datasets && backup.datasets.gas_dagen;
  if (!gas) throw new Error('De backup bevat geen gasgegevens.');
  // Opnieuw door dezelfde controle als een CSV-import: een backup is ook invoer van buiten.
  const { dagen } = controleerRijen(gas.rijen);
  return {
    gemaakt: typeof backup.gemaakt === 'string' ? backup.gemaakt.slice(0, 30) : null,
    gas_dagen: { bron: String(gas.bron || 'backup').slice(0, 200), rijen: gas.rijen, aantal: dagen.length },
  };
}
