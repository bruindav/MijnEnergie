// fix-1: opslaglaag. De rest van de app praat alleen met deze interface, zodat er later
// een Firebase-variant naast kan komen (zie docs/ontwerp.md, "Opslag").
//
// Interface (alle methodes async):
//   laad()                 -> { gas_dagen: {bron, bijgewerkt, rijen[]} } of null
//   bewaar(dataset, data)  -> void
//   wis()                  -> void
//
// Backup: exporteerBackup()/leesBackup() werken op elk opslagtype; het bestand is
// gewone JSON die de gebruiker zelf bewaart.

import { controleerRijen } from './data.js';

const SLEUTEL = 'mijnenergie.v1';
export const BACKUP_FORMAAT = 'mijnenergie-backup';
export const BACKUP_VERSIE = 1;
const MAX_BACKUP_BYTES = 20 * 1024 * 1024;

/** Lokaal: alles staat in de browser van dit apparaat (localStorage). */
export class LokaleOpslag {
  constructor() { this.naam = 'Alleen op dit apparaat'; }

  async laad() {
    try {
      const ruw = localStorage.getItem(SLEUTEL);
      return ruw ? JSON.parse(ruw) : null;
    } catch {
      return null;
    }
  }

  async bewaar(dataset, data) {
    const huidig = (await this.laad()) || {};
    huidig[dataset] = { ...data, bijgewerkt: new Date().toISOString() };
    try {
      localStorage.setItem(SLEUTEL, JSON.stringify(huidig));
    } catch {
      throw new Error('Opslaan in de browser lukte niet (privévenster of opslag vol). Maak een backup om je gegevens te bewaren.');
    }
  }

  async wis() {
    try { localStorage.removeItem(SLEUTEL); } catch { /* niets te wissen */ }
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
