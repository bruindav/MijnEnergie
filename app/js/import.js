// fix-37: een regel die precies dubbel in het bestand staat telt één keer.
// fix-6: herkent ook meterstanden (OpnameDatum + StandNormaal/StandDal/Teruglevering..., of Gas) voor stroom en gas.
// fix-3: bestanden van energieleveranciers direct inlezen (Excel .xlsx en .csv).
// Herkent zelf het formaat:
//   - dag-CSV van MijnEnergie (kolommen datum, m3, ...)
//   - uurwaarden met een tijdstip per regel, zoals het oude verbruiksoverzicht
//     ("JJJJ-MM-DD UU:MM", kolom "Verbruik (€)") en de nieuwe exports ("DD-MM-JJJJ UU:MM",
//     kolom "Marktprijskosten", kolom "Geschat")
//   - dagwaarden met alleen een datum per regel
// en telt uurwaarden op per dag (dag = 07:00–23:00, nacht = 23:00–07:00).

import { leesCsv, splitsRegel, getal } from './data.js';
import { leesXlsx, excelDatum } from './xlsx.js';

const MAX_CSV = 20 * 1024 * 1024;

// fix-6: registers van een meterstandenbestand, herkend aan de kopteksten.
const STROOM_REGISTERS = [
  { veld: 'kwh_normaal', test: (k) => /stand/.test(k) && /normaal|hoog|piek|t2/.test(k) && !/terug/.test(k) },
  { veld: 'kwh_dal', test: (k) => /stand/.test(k) && /dal|laag|t1/.test(k) && !/terug/.test(k) },
  { veld: 'terug_normaal', test: (k) => /terug/.test(k) && /normaal|hoog|piek|t2/.test(k) },
  { veld: 'terug_dal', test: (k) => /terug/.test(k) && /dal|laag|t1/.test(k) },
];

/** Herkent een tabel met meterstanden. Geeft {drager, standen, velden} of null. */
export function leesMeterstanden(rijen) {
  const kopIndex = rijen.findIndex((r) => r && r.some((c) => typeof c === 'string' && /opname|stand|teruglevering/i.test(c)));
  const kop = kopIndex >= 0 ? rijen[kopIndex].map(tekst) : (rijen[0] || []).map(tekst);
  const datumKol = kop.findIndex((k) => /datum|date/.test(k));
  if (datumKol < 0) return null;
  let registers = STROOM_REGISTERS.map((r) => ({ veld: r.veld, kol: kop.findIndex(r.test) })).filter((r) => r.kol >= 0);
  let drager = 'stroom';
  if (!registers.length) {
    const gasKol = kop.findIndex((k, i) => i !== datumKol && /^gas|stand.*gas|gas.*stand|m3|m³/.test(k));
    const isStanden = kop.some((k) => /opname|stand/.test(k));
    if (gasKol < 0 || !isStanden) return null;
    registers = [{ veld: 'm3', kol: gasKol }];
    drager = 'gas';
  }
  const standen = [];
  for (let i = Math.max(kopIndex, 0) + 1; i < rijen.length; i++) {
    const r = rijen[i];
    if (!r) continue;
    const tijd = leesTijdstip(r[datumKol]);
    if (!tijd) continue;
    const waarden = registers.map((reg) => getal(r[reg.kol]) ?? 0);
    if (waarden.some((w) => w < 0 || w > 1e8)) continue;
    standen.push({ datum: tijd.datum, waarden });
  }
  if (!standen.length) return null;
  // Cumulatief? Het grootste deel van de opeenvolgende standen mag niet dalen.
  const gesorteerd = standen.slice().sort((a, b) => a.datum.localeCompare(b.datum));
  let dalend = 0;
  for (let i = 1; i < gesorteerd.length; i++) if (gesorteerd[i].waarden[0] < gesorteerd[i - 1].waarden[0]) dalend++;
  if (dalend > gesorteerd.length * 0.1) return null;
  return { drager, standen, velden: registers.map((r) => r.veld), kolommen: registers.map((r) => String(rijen[Math.max(kopIndex, 0)][r.kol] ?? '').trim()) };
}
const DAG_START = 7;
const DAG_EINDE = 23;

/** Tijdstip uit een cel: geeft {datum, uur|null} of null. */
export function leesTijdstip(waarde) {
  if (typeof waarde === 'number') {
    if (waarde < 20000 || waarde > 80000) return null; // geen plausibel Excel-serienummer (1954–2119)
    const { datum, uur } = excelDatum(waarde);
    return { datum, uur: Number.isInteger(waarde) ? null : uur };
  }
  if (typeof waarde !== 'string') return null;
  const s = waarde.trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2}):\d{2})?/);
  if (m) return geldig(m[1], m[2], m[3], m[4]);
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})(?:[ T](\d{1,2}):\d{2})?/);
  if (m) return geldig(m[3], m[2], m[1], m[4]);
  return null;
}

function geldig(j, mnd, d, u) {
  const datum = `${j}-${String(mnd).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const t = new Date(`${datum}T00:00:00Z`);
  if (Number.isNaN(t.getTime()) || t.toISOString().slice(0, 10) !== datum) return null;
  const uur = u === undefined ? null : Number(u);
  if (uur !== null && (uur < 0 || uur > 23)) return null;
  return { datum, uur };
}

const tekst = (v) => (v === null || v === undefined ? '' : String(v)).trim().toLowerCase();

/** Kiest de kolommen op basis van kopteksten, met de oude scripts als terugval. */
function kiesKolommen(kop, tijdKolom, voorbeeldTijd) {
  const k = kop.map(tekst);
  const zoek = (goed, fout = null) => k.findIndex((t, i) => i !== tijdKolom && goed.test(t) && !(fout && fout.test(t)));
  if (k.some((t) => /kwh/.test(t)) && !k.some((t) => /m3|m³/.test(t))) {
    throw new Error('Dit lijkt stroomverbruik per uur of dag (kWh). Dat wordt nog niet ondersteund; meterstanden van stroom wel.');
  }
  let m3 = zoek(/m3|m³|volume/, /€|eur|kost|prijs|tarief/);
  if (m3 < 0) m3 = zoek(/verbruik|gas/, /€|eur|kost|prijs|tarief/);
  let euro = zoek(/marktprijskosten/);
  if (euro < 0) euro = zoek(/verbruik.*(€|eur)|(€|eur).*verbruik/);
  if (euro < 0) euro = zoek(/kosten|€|eur/, /per m|tarief|opslag|totaal/);
  const geschat = zoek(/geschat|schatting|estimat/);
  // Terugval: de vaste kolomposities uit de importscripts van de overdracht.
  if (m3 < 0) {
    const oud = /^\d{4}-/.test(String(voorbeeldTijd));
    m3 = oud ? 3 : 1;
    if (euro < 0) euro = oud ? 4 : 2;
  }
  return { m3, euro, geschat };
}

/** fix-37: laatste zondag van oktober, de dag waarop de klok een uur teruggaat. */
function isWintertijdDag(datum) {
  return datum.slice(5, 7) === '10' && Number(datum.slice(8)) >= 25 && new Date(`${datum}T00:00:00Z`).getUTCDay() === 0;
}

/** Zet een tabel (rijen met cellen) om naar dagen. */
export function leesTabel(rijen, naam = 'bestand') {
  // 1. Welke kolom bevat de tijdstippen? Kijk naar de eerste 300 niet-lege regels.
  const steekproef = rijen.filter((r) => r && r.length).slice(0, 300);
  const telling = new Map();
  for (const r of steekproef) {
    for (let i = 0; i < Math.min(r.length, 5); i++) if (leesTijdstip(r[i])) telling.set(i, (telling.get(i) || 0) + 1);
  }
  if (!telling.size) throw new Error('geen datums of tijdstippen gevonden.');
  const tijdKolom = [...telling].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0];

  // 2. Kopregel = laatste regel met tekst vóór de eerste dataregel.
  const eersteData = rijen.findIndex((r) => r && leesTijdstip(r[tijdKolom]));
  let kop = [];
  for (let i = eersteData - 1; i >= 0; i--) {
    const r = rijen[i] || [];
    if (r.filter((c) => typeof c === 'string' && c.trim()).length >= 2) { kop = r; break; }
  }
  const kol = kiesKolommen(kop, tijdKolom, rijen[eersteData][tijdKolom]);

  // 3. Optellen per dag.
  const perDag = new Map();
  let regels = 0; let overgeslagen = 0; let metUur = 0;
  const gezien = new Set(); let dubbel = 0; // fix-37
  for (let i = eersteData; i < rijen.length; i++) {
    const r = rijen[i];
    if (!r) continue;
    const t = leesTijdstip(r[tijdKolom]);
    if (!t) continue;
    const m3 = getal(r[kol.m3]);
    if (m3 === null || m3 < 0 || m3 > 1000) { overgeslagen++; continue; }
    // fix-37: precies dezelfde regel telt één keer. Het uur van 02:00 in oktober bestaat wel echt twee keer (wintertijd).
    const sleutel = JSON.stringify(r);
    if (gezien.has(sleutel) && !(t.uur === 2 && isWintertijdDag(t.datum))) { dubbel++; continue; }
    gezien.add(sleutel);
    regels++;
    if (t.uur !== null) metUur++;
    let d = perDag.get(t.datum);
    if (!d) { d = { datum: t.datum, m3: 0, m3_dag: 0, m3_nacht: 0, euro: null, geschat_uren: 0, uren: 0 }; perDag.set(t.datum, d); }
    d.m3 += m3;
    d.uren++;
    if (t.uur !== null) {
      if (t.uur >= DAG_START && t.uur < DAG_EINDE) d.m3_dag += m3; else d.m3_nacht += m3;
    }
    const e = kol.euro >= 0 ? getal(r[kol.euro]) : null;
    if (e !== null) d.euro = (d.euro ?? 0) + e;
    if (kol.geschat >= 0) {
      const g = tekst(r[kol.geschat]);
      if (g && !['nee', 'no', 'false', '0', 'n'].includes(g)) d.geschat_uren++;
    }
  }
  if (!regels) throw new Error('geen verbruikswaarden gevonden.');
  const uurdata = metUur > regels / 2;
  const dagen = [...perDag.values()].sort((a, b) => a.datum.localeCompare(b.datum)).map((d) => ({
    datum: d.datum,
    m3: rond(d.m3, 3),
    m3_dag: uurdata ? rond(d.m3_dag, 3) : null,
    m3_nacht: uurdata ? rond(d.m3_nacht, 3) : null,
    euro: d.euro === null ? null : rond(d.euro, 2),
    temp_gem: null, temp_min: null, temp_max: null,
    geschat_uren: d.geschat_uren,
  }));
  const waarschuwingen = [];
  if (dubbel) waarschuwingen.push(`${dubbel} dubbele regels in het bestand één keer geteld.`); // fix-37
  if (overgeslagen) waarschuwingen.push(`${overgeslagen} regels zonder geldig verbruik overgeslagen.`);
  const nullen = dagen.filter((d) => d.m3 === 0).map((d) => d.datum);
  if (nullen.length) waarschuwingen.push(`${nullen.length} ${nullen.length === 1 ? 'dag' : 'dagen'} met 0 m³ (mogelijk ontbrekende meting): ${nullen.slice(0, 3).join(', ')}${nullen.length > 3 ? ', …' : ''}.`);
  const kopNaam = (i) => (i >= 0 && kop[i] ? String(kop[i]).trim() : i >= 0 ? `kolom ${i + 1}` : '—');
  return {
    dagen,
    waarschuwingen,
    uitleg: `${uurdata ? 'uurwaarden' : 'dagwaarden'}; verbruik uit "${kopNaam(kol.m3)}", ${kol.euro >= 0 ? `kosten uit "${kopNaam(kol.euro)}"` : 'geen kosten'}${kol.geschat >= 0 ? `, geschat uit "${kopNaam(kol.geschat)}"` : ''}`,
  };
}

const rond = (v, n) => Math.round(v * 10 ** n) / 10 ** n;

function csvNaarRijen(tekstInhoud) {
  const regels = tekstInhoud.replace(/^﻿/, '').split(/\r?\n/).filter((r) => r.trim() !== '');
  const eerste = regels.find((r) => !r.trimStart().startsWith('#')) || '';
  const kandidaten = [';', '\t', ','];
  const scheiding = kandidaten.sort((a, b) => eerste.split(b).length - eerste.split(a).length)[0];
  return regels.map((r) => splitsRegel(r, scheiding));
}

/**
 * Leest één bestand van welke soort ook. Geeft {dagen, waarschuwingen, uitleg}.
 * De dagen hebben dezelfde velden als een dag-CSV (zonder afgeleide velden).
 */
export async function leesImportBestand(bestand) {
  const naam = bestand.name;
  if (/\.xlsx$/i.test(naam)) {
    const bladen = await leesXlsx(bestand);
    let laatsteFout = null;
    // Probeer het blad met de meeste regels eerst.
    for (const blad of bladen.slice().sort((a, b) => b.rijen.length - a.rijen.length)) {
      try {
        const ms = leesMeterstanden(blad.rijen);
        if (ms) return { soort: 'meterstanden', ...ms, uitleg: `${naam}: meterstanden ${ms.drager} (${ms.kolommen.join(', ')})` };
        const r = leesTabel(blad.rijen, naam);
        return { ...r, uitleg: `${naam}: Excel, blad "${blad.naam}", ${r.uitleg}` };
      } catch (fout) { laatsteFout = fout; }
    }
    throw laatsteFout;
  }
  if (/\.xls$/i.test(naam)) throw new Error(`oude .xls-bestanden worden niet ondersteund. Open het in Excel en sla het op als .xlsx of .csv.`);
  if (/\.(csv|txt)$/i.test(naam)) {
    if (bestand.size > MAX_CSV) throw new Error('bestand is groter dan 20 MB.');
    const inhoud = await bestand.text();
    const kopregel = (inhoud.replace(/^﻿/, '').split(/\r?\n/).find((r) => r.trim() && !r.trimStart().startsWith('#')) || '').toLowerCase();
    const velden = kopregel.split(/[;,\t]/).map((v) => v.trim().replace(/"/g, ''));
    if (velden.includes('datum') && velden.includes('m3')) {
      const { dagen, waarschuwingen } = leesCsv(inhoud);
      return { dagen, waarschuwingen, uitleg: `${naam}: dag-CSV van MijnEnergie` };
    }
    const rijen = csvNaarRijen(inhoud);
    const ms = leesMeterstanden(rijen);
    if (ms) return { soort: 'meterstanden', ...ms, uitleg: `${naam}: meterstanden ${ms.drager} (${ms.kolommen.join(', ')})` };
    const r = leesTabel(rijen, naam);
    return { ...r, uitleg: `${naam}: CSV, ${r.uitleg}` };
  }
  throw new Error('onbekend bestandstype. Kies .xlsx of .csv.');
}

/**
 * Voegt nieuwe dagen samen met bestaande. Een nieuwe dag vervangt een bestaande, behalve als de
 * nieuwe 0 m³ heeft en de bestaande niet (zoals 1 april 2026 in de overdracht). Ontbrekende
 * temperaturen in de nieuwe dag worden aangevuld uit de bestaande.
 */
export function voegSamen(bestaand, nieuw, { alleenAanvullen = false } = {}) {
  const per = new Map(bestaand.map((d) => [d.datum, { ...d }]));
  let toegevoegd = 0; let vervangen = 0; let behouden = 0;
  for (const n of nieuw) {
    const oud = per.get(n.datum);
    if (!oud) { per.set(n.datum, { ...n }); toegevoegd++; continue; }
    if (alleenAanvullen) { behouden++; continue; }
    if (n.m3 === 0 && oud.m3 > 0) { behouden++; continue; }
    const samen = { ...oud, ...n };
    for (const k of ['temp_gem', 'temp_min', 'temp_max', 'm3_dag', 'm3_nacht', 'euro']) {
      if (!(k in oud)) continue;
      if ((n[k] === null || n[k] === undefined) && oud[k] !== null && oud[k] !== undefined) samen[k] = oud[k];
    }
    per.set(n.datum, samen);
    vervangen++;
  }
  return {
    dagen: [...per.values()].sort((a, b) => a.datum.localeCompare(b.datum)),
    toegevoegd, vervangen, behouden,
  };
}
