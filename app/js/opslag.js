// fix-10: meerdere adressen. Elk adres heeft eigen datasets; het eerste adres (id "hoofd") gebruikt de
//         bestaande plek, zodat bestaande gegevens zonder migratie onder dat adres vallen.
// fix-1: opslaglaag. De rest van de app praat alleen met deze interface.
// fix-6: meerdere datasets (gas_dagen, stroom_dagen) in opslag en backup.
// fix-2: lokale opslag in IndexedDB (in plaats van localStorage) en cloudopslag in de eigen
//        Firebase van de eigenaar (zie firebase.js en docs/ontwerp.md, "Opslag").
//
// Interface (alle methodes async, behalve kiesAdres):
//   laad()                 -> { gas_dagen: {bron, bijgewerkt, rijen[]} } of null   (van het gekozen adres)
//   bewaar(dataset, data)  -> void                                                  (idem)
//   wis()                  -> void                                                  (alleen het gekozen adres)
//   adressen()             -> [{id, naam}]   (altijd minstens het hoofdadres)
//   bewaarAdressen(lijst)  -> void
//   kiesAdres(id)          -> zet het adres waarop laad/bewaar/wis werken
//   verwijderAdres(id)     -> wist de gegevens van dat adres en haalt het uit de lijst (niet het hoofdadres)
//
// Backup: exporteerBackup()/leesBackup() werken op elk opslagtype; het bestand is
// gewone JSON die de gebruiker zelf bewaart. Zo zet je ook data over van lokaal naar Firebase.

import { controleer, DRAGERS } from './drager.js';
import { schoneLocatie } from './temperatuur.js'; // fix-12
import { schoneKosten } from './kosten.js'; // fix-14

export const DATASETS = Object.values(DRAGERS).map((d) => d.dataset);

const DB_NAAM = 'mijnenergie';
const DB_VERSIE = 1;
const STORE = 'datasets';
const OUDE_SLEUTEL = 'mijnenergie.v1'; // localStorage uit fix-1
export const BACKUP_FORMAAT = 'mijnenergie-backup';
export const BACKUP_VERSIE = 1;
const MAX_BACKUP_BYTES = 20 * 1024 * 1024;

// ---------- adressen (fix-10) ----------
export const HOOFDADRES = 'hoofd';
const ADRES_ID_RE = /^[a-z0-9]{1,20}$/;
const MAX_ADRESSEN = 20;
export const STANDAARD_ADRESSEN = [{ id: HOOFDADRES, naam: 'Mijn adres' }];

/** Maakt een adresnaam veilig en kort; gebruikt alleen tekst, nooit HTML. */
export function schoneNaam(naam) {
  return String(naam ?? '').replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
}

/** Controleert een adreslijst; het hoofdadres staat altijd vooraan. */
export function schoneAdressen(lijst) {
  const uit = [];
  const gezien = new Set();
  for (const a of Array.isArray(lijst) ? lijst : []) {
    if (!a || !ADRES_ID_RE.test(String(a.id)) || gezien.has(a.id)) continue;
    const naam = schoneNaam(a.naam) || (a.id === HOOFDADRES ? 'Mijn adres' : 'Adres');
    const locatie = schoneLocatie(a.locatie); // fix-12: plek voor het weer, optioneel
    const adres = locatie ? { id: a.id, naam, locatie } : { id: a.id, naam };
    if (a.kosten) adres.kosten = schoneKosten(a.kosten); // fix-14: tarieven en vaste kosten van dit adres
    uit.push(adres);
    gezien.add(a.id);
  }
  if (!gezien.has(HOOFDADRES)) uit.unshift({ ...STANDAARD_ADRESSEN[0] });
  else uit.sort((a, b) => (a.id === HOOFDADRES ? -1 : b.id === HOOFDADRES ? 1 : 0));
  return uit.slice(0, MAX_ADRESSEN);
}

export function nieuwAdresId() {
  const b = new Uint8Array(5);
  crypto.getRandomValues(b);
  return `a${[...b].map((x) => x.toString(16).padStart(2, '0')).join('')}`;
}

function controleerAdresId(id) {
  if (!ADRES_ID_RE.test(String(id))) throw new Error('Ongeldig adres.');
  return id;
}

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
    this.adres = HOOFDADRES;
  }

  kiesAdres(id) { this.adres = controleerAdresId(id); }

  /** Sleutel van een dataset voor een adres; het hoofdadres houdt de sleutels van vóór fix-10. */
  sleutel(dataset, adres = this.adres) {
    return adres === HOOFDADRES ? dataset : `${adres}/${dataset}`;
  }

  async adressen() {
    const db = await this.verbind();
    return schoneAdressen(await transactie(db, 'readonly', (s) => verzoekAlsBelofte(s.get('_adressen'))));
  }

  async bewaarAdressen(lijst) {
    const db = await this.verbind();
    await transactie(db, 'readwrite', (s) => s.put(schoneAdressen(lijst), '_adressen'));
  }

  async verwijderAdres(id) {
    if (controleerAdresId(id) === HOOFDADRES) throw new Error('Het eerste adres kan niet weg.');
    const db = await this.verbind();
    await transactie(db, 'readwrite', (s) => { for (const naam of DATASETS) s.delete(this.sleutel(naam, id)); });
    await this.bewaarAdressen((await this.adressen()).filter((a) => a.id !== id));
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
    const uit = {};
    for (const naam of DATASETS) {
      const data = await transactie(db, 'readonly', (s) => verzoekAlsBelofte(s.get(this.sleutel(naam))));
      if (data) uit[naam] = data;
    }
    return Object.keys(uit).length ? uit : null;
  }

  async bewaar(dataset, data) {
    const db = await this.verbind();
    if (!DATASETS.includes(dataset)) throw new Error(`Onbekende dataset: ${dataset}`);
    await transactie(db, 'readwrite', (s) => s.put({ ...data, bijgewerkt: new Date().toISOString() }, this.sleutel(dataset)));
  }

  async wis() {
    const db = await this.verbind();
    // fix-10: alleen de datasets van het gekozen adres; andere adressen en de adreslijst blijven staan
    await transactie(db, 'readwrite', (s) => { for (const naam of DATASETS) s.delete(this.sleutel(naam)); });
  }
}

/** Maakt een backupbestand (Blob) van alles wat in de opslag staat. */
export async function exporteerBackup(opslag, adresNaam = null) {
  const inhoud = (await opslag.laad()) || {};
  const backup = {
    formaat: BACKUP_FORMAAT,
    versie: BACKUP_VERSIE,
    gemaakt: new Date().toISOString(),
    adres: adresNaam ? schoneNaam(adresNaam) : undefined, // fix-10: alleen ter herkenning
    datasets: inhoud,
  };
  return new Blob([JSON.stringify(backup)], { type: 'application/json' });
}

/**
 * Leest en controleert een backupbestand. Geeft {gemaakt, datasets: {naam: {bron, rijen}}, aantallen}
 * terug; schrijft nog niets weg.
 */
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
  const datasets = {};
  const aantallen = {};
  for (const drager of Object.values(DRAGERS)) {
    const ds = backup.datasets && backup.datasets[drager.dataset];
    if (!ds) continue;
    // Opnieuw door dezelfde controle als een import: een backup is ook invoer van buiten.
    const rijen = controleer(drager.naam, ds.rijen);
    datasets[drager.dataset] = { bron: String(ds.bron || 'backup').slice(0, 200), rijen };
    aantallen[drager.naam] = rijen.length;
  }
  if (!Object.keys(datasets).length) throw new Error('De backup bevat geen gegevens.');
  return { gemaakt: typeof backup.gemaakt === 'string' ? backup.gemaakt.slice(0, 30) : null, adres: schoneNaam(backup.adres) || null, datasets, aantallen };
}
