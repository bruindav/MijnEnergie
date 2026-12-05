// fix-3: splitsRegel en getal worden ook door import.js gebruikt.
// fix-1: inlezen, controleren en lokaal bewaren van verbruiksdata per dag.
// Opslaan gebeurt via opslag.js; dit bestand leest en controleert alleen.

export const KOLOMMEN_VERPLICHT = ['datum', 'm3'];
export const KOLOMMEN_OPTIONEEL = [
  'm3_dag', 'm3_nacht', 'euro', 'temp_gem', 'temp_min', 'temp_max', 'geschat_uren',
];
const MAX_BESTAND_BYTES = 10 * 1024 * 1024; // 10 MB is ruim genoeg voor tientallen jaren dagdata
const MAX_RIJEN = 40000;
const DATUM_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Splitst één CSV-regel; ondersteunt komma of puntkomma en eenvoudige aanhalingstekens. */
export function splitsRegel(regel, scheiding) {
  const uit = [];
  let veld = '';
  let tussenQuotes = false;
  for (let i = 0; i < regel.length; i++) {
    const c = regel[i];
    if (c === '"') {
      if (tussenQuotes && regel[i + 1] === '"') { veld += '"'; i++; }
      else tussenQuotes = !tussenQuotes;
    } else if (c === scheiding && !tussenQuotes) {
      uit.push(veld); veld = '';
    } else {
      veld += c;
    }
  }
  uit.push(veld);
  return uit.map((v) => v.trim());
}

/** Getal uit tekst; accepteert ook een decimale komma. Leeg of ongeldig wordt null. */
export function getal(tekst) {
  if (tekst === undefined || tekst === null) return null;
  const t = String(tekst).trim().replace(',', '.');
  if (t === '') return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

function geldigeDatum(s) {
  if (!DATUM_RE.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/**
 * Leest CSV-tekst in het formaat van gasverbruik_per_dag.csv.
 * Regels die met # beginnen zijn commentaar. Geeft {dagen, waarschuwingen} terug,
 * of gooit een Error met een begrijpelijke Nederlandse melding.
 */
export function leesCsv(tekst) {
  const regels = tekst.replace(/^﻿/, '').split(/\r?\n/)
    .filter((r) => r.trim() !== '' && !r.trimStart().startsWith('#'));
  if (regels.length < 2) throw new Error('Het bestand bevat geen gegevensregels.');
  if (regels.length - 1 > MAX_RIJEN) throw new Error(`Te veel regels (meer dan ${MAX_RIJEN}).`);

  const scheiding = regels[0].includes(';') && !regels[0].includes(',') ? ';' : ',';
  const kop = splitsRegel(regels[0], scheiding).map((k) => k.toLowerCase());
  for (const k of KOLOMMEN_VERPLICHT) {
    if (!kop.includes(k)) throw new Error(`Kolom "${k}" ontbreekt. Verplicht: ${KOLOMMEN_VERPLICHT.join(', ')}.`);
  }
  const idx = Object.fromEntries(kop.map((k, i) => [k, i]));

  const perDatum = new Map();
  const waarschuwingen = [];
  let fouten = 0;
  for (let r = 1; r < regels.length; r++) {
    const v = splitsRegel(regels[r], scheiding);
    const datum = v[idx.datum];
    const m3 = getal(v[idx.m3]);
    if (!geldigeDatum(datum) || m3 === null || m3 < 0 || m3 > 1000) {
      fouten++;
      if (fouten <= 5) waarschuwingen.push(`Regel ${r + 1} overgeslagen (ongeldige datum of m³).`);
      continue;
    }
    const dag = { datum, m3 };
    for (const k of KOLOMMEN_OPTIONEEL) {
      dag[k] = k in idx ? getal(v[idx[k]]) : null;
    }
    if (perDatum.has(datum)) waarschuwingen.push(`Datum ${datum} komt dubbel voor; laatste regel gebruikt.`);
    perDatum.set(datum, dag);
  }
  if (fouten > 5) waarschuwingen.push(`In totaal ${fouten} regels overgeslagen.`);
  if (perDatum.size === 0) throw new Error('Geen geldige regels gevonden.');

  const dagen = [...perDatum.values()].sort((a, b) => a.datum.localeCompare(b.datum));
  return { dagen: verrijk(dagen), waarschuwingen };
}

/** Controleert rijen uit een backup (zelfde regels als bij CSV-import). */
export function controleerRijen(rijen) {
  if (!Array.isArray(rijen) || rijen.length > MAX_RIJEN) throw new Error('Backup bevat geen geldige lijst met dagen.');
  const kop = ['datum', 'm3', ...KOLOMMEN_OPTIONEEL];
  const csv = [kop.join(',')].concat(rijen.map((r) => kop.map((k) => {
    const v = r && typeof r === 'object' ? r[k] : null;
    return v === null || v === undefined ? '' : String(v).replace(/[",\n\r]/g, '');
  }).join(','))).join('\n');
  return leesCsv(csv);
}

/** Alleen de opgeslagen velden (zonder afgeleide velden). */
export function kaleRijen(dagen) {
  return dagen.map((d) => Object.fromEntries(['datum', 'm3', ...KOLOMMEN_OPTIONEEL].map((k) => [k, d[k] ?? null])));
}

/** ISO-week als "2025-W03". */
export function isoWeek(datum) {
  const d = new Date(`${datum}T00:00:00Z`);
  const dagNr = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - dagNr + 3);
  const jaar = d.getUTCFullYear();
  const eersteDonderdag = new Date(Date.UTC(jaar, 0, 4));
  const week = 1 + Math.round(((d - eersteDonderdag) / 86400000 - 3 + ((eersteDonderdag.getUTCDay() + 6) % 7)) / 7);
  return `${jaar}-W${String(week).padStart(2, '0')}`;
}

/** Voegt afgeleide velden toe: jaar, maand, week, graaddagen (zie docs/rekenregels.md). */
export function verrijk(dagen) {
  return dagen.map((d) => ({
    ...d,
    jaar: Number(d.datum.slice(0, 4)),
    maand: Number(d.datum.slice(5, 7)),
    week: isoWeek(d.datum),
    graaddagen: d.temp_gem === null ? null : Math.max(0, 18 - d.temp_gem),
  }));
}

export async function leesBestand(bestand) {
  if (bestand.size > MAX_BESTAND_BYTES) throw new Error('Bestand is groter dan 10 MB.');
  if (!/\.(csv|txt)$/i.test(bestand.name)) throw new Error('Kies een .csv-bestand.');
  return leesCsv(await bestand.text());
}

/** Overzicht van de dekking: periode, ontbrekende dagen, (deels) geschatte dagen. */
export function dekking(dagen) {
  const eerste = dagen[0].datum;
  const laatste = dagen[dagen.length - 1].datum;
  const aanwezig = new Set(dagen.map((d) => d.datum));
  const ontbrekend = [];
  for (let t = Date.parse(`${eerste}T00:00:00Z`); t <= Date.parse(`${laatste}T00:00:00Z`); t += 86400000) {
    const s = new Date(t).toISOString().slice(0, 10);
    if (!aanwezig.has(s)) ontbrekend.push(s);
  }
  return {
    eerste,
    laatste,
    aantal: dagen.length,
    ontbrekend,
    geschat: dagen.filter((d) => (d.geschat_uren ?? 0) > 0).map((d) => d.datum),
    heeftTemp: dagen.some((d) => d.temp_gem !== null),
    heeftEuro: dagen.some((d) => d.euro !== null),
  };
}
