// fix-40: stroomprijs per dag vanaf 2022 (data/stroomhistorie.json) voor de stroomkosten in het overzicht.
// fix-29: actuele stroomprijs per uur (data/stroomprijzen.json) en energiebelasting stroom.
// fix-28: geeft ook door of de reeks verouderd is (ophalen mislukt, laatst bekende reeks behouden).
// fix-9: rekenregels voor het tabblad Gasprijs (zie docs/rekenregels.md, "Kosten en prijzen").
// Tarieven komen uit app/data/publiek (CBS, energiebelasting); de actuele dagprijs uit data/dagprijzen.json,
// dat de publicatie-workflow dagelijks ophaalt. Alles van het eigen domein, dus binnen de CSP.
import { splitsRegel, getal } from './data.js';
import { schoneStroomhistorie } from './dagkosten.js';

export const STANDAARD_OPSLAG = 0.13; // €/m³ incl. btw, inkoopvergoeding van een dynamisch contract
export const BTW = 1.21;
export const STANDAARD_OPSLAG_STROOM = 0.02; // fix-29: €/kWh incl. btw, gangbare inkoopvergoeding dynamisch stroom

/** Leest een kleine CSV met # commentaarregels tot een lijst objecten. */
function leesTabel(tekst) {
  const regels = tekst.split(/\r?\n/).filter((r) => r.trim() && !r.trimStart().startsWith('#'));
  const kop = splitsRegel(regels[0], ',');
  return regels.slice(1).map((r) => {
    const v = splitsRegel(r, ',');
    return Object.fromEntries(kop.map((k, i) => [k, v[i]]));
  });
}

async function haalTekst(pad) {
  const r = await fetch(pad, { cache: 'no-cache' });
  if (!r.ok) throw new Error(`${pad}: HTTP ${r.status}`);
  return r.text();
}

/** Laadt CBS-leveringstarief per maand en energiebelasting per jaar. */
export async function laadTarieven() {
  const [cbs, eb] = await Promise.all([
    haalTekst('data/publiek/cbs_leveringstarief.csv'),
    haalTekst('data/publiek/energiebelasting_gas.csv'),
  ]);
  const cbsRijen = leesTabel(cbs)
    .map((r) => ({ maand: r.maand, tarief: getal(r.tarief_m3), opmerking: r.opmerking || '' }))
    .filter((r) => /^\d{4}-\d{2}$/.test(r.maand) && r.tarief !== null)
    .sort((a, b) => a.maand.localeCompare(b.maand));
  const ebRijen = leesTabel(eb)
    .map((r) => ({ jaar: Number(r.jaar), tarief: getal(r.eb_m3_incl_btw) }))
    .filter((r) => Number.isInteger(r.jaar) && r.tarief !== null)
    .sort((a, b) => a.jaar - b.jaar);
  if (!cbsRijen.length || !ebRijen.length) throw new Error('Tarieven ontbreken.');
  return {
    cbs: new Map(cbsRijen.map((r) => [r.maand, r.tarief])),
    cbsLaatste: cbsRijen[cbsRijen.length - 1],
    cbsEerste: cbsRijen[0].maand,
    eb: new Map(ebRijen.map((r) => [r.jaar, r.tarief])),
    ebLaatste: ebRijen[ebRijen.length - 1],
  };
}

/** CBS-tarief voor een maand (JJJJ-MM); ontbreekt de maand, dan de laatst bekende maand ervoor. */
export function cbsTarief(t, maand) {
  if (t.cbs.has(maand)) return t.cbs.get(maand);
  if (maand > t.cbsLaatste.maand) return t.cbsLaatste.tarief;
  let beste = null;
  for (const [m, v] of t.cbs) if (m <= maand) beste = v;
  return beste ?? t.cbs.get(t.cbsEerste);
}

/** Energiebelasting incl. btw voor een jaar; ontbreekt het jaar, dan het dichtstbijzijnde bekende jaar. */
export function ebTarief(t, jaar) {
  if (t.eb.has(jaar)) return t.eb.get(jaar);
  if (jaar > t.ebLaatste.jaar) return t.ebLaatste.tarief;
  return t.eb.values().next().value;
}

/**
 * Prijzen per periode. instellingen: { opslag, totaal (bool), vast: 'cbs' | getal (eigen leveringstarief) }.
 * Alleen dagen met kosten (euro) én verbruik tellen mee; alle prijzen zijn gewogen naar het verbruik.
 */
export function prijsPerPeriode(dagen, soort, tarieven, instellingen) {
  const sleutel = {
    dag: (d) => d.datum, week: (d) => d.week, maand: (d) => d.datum.slice(0, 7), jaar: (d) => String(d.jaar), alles: () => 'alles',
  }[soort];
  const groepen = new Map();
  for (const d of dagen) {
    if (d.euro === null || d.euro === undefined || !(d.m3 > 0)) continue;
    const k = sleutel(d);
    if (!groepen.has(k)) groepen.set(k, { sleutel: k, van: d.datum, tot: d.datum, jaar: d.jaar, dagen: 0, m3: 0, euro: 0, vastM3: 0, ebM3: 0 });
    const g = groepen.get(k);
    const vast = instellingen.vast === 'cbs' ? cbsTarief(tarieven, d.datum.slice(0, 7)) : instellingen.vast;
    g.tot = d.datum; g.dagen++; g.m3 += d.m3; g.euro += d.euro;
    g.vastM3 += vast * d.m3;
    g.ebM3 += ebTarief(tarieven, d.jaar) * d.m3;
  }
  return [...groepen.values()].map((g) => {
    const eb = instellingen.totaal ? g.ebM3 / g.m3 : 0;
    const kaal = g.euro / g.m3;
    const jouw = kaal + instellingen.opslag + eb;
    const vast = g.vastM3 / g.m3 + eb;
    return {
      sleutel: g.sleutel, van: g.van, tot: g.tot, jaar: g.jaar, dagen: g.dagen, m3: g.m3, euro: g.euro,
      kaal, jouw, vast, eb,
      // positief = dynamisch was goedkoper dan vast (energiebelasting valt weg: zit in beide)
      voordeel: (vast - jouw) * g.m3,
    };
  });
}

/** Actuele dagprijzen (kale marktprijs excl. btw per gasdag), of null als het bestand er (nog) niet is. */
export async function laadDagprijzen() {
  try {
    const r = await fetch('data/dagprijzen.json', { cache: 'no-cache' });
    if (!r.ok) return null;
    const j = await r.json();
    const dagen = (Array.isArray(j.dagen) ? j.dagen : [])
      .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d.datum) && Number.isFinite(d.prijs) && d.prijs > 0 && d.prijs < 5)
      .sort((a, b) => a.datum.localeCompare(b.datum));
    if (!dagen.length) return null;
    const bronUrl = /^https:\/\/[a-z0-9.-]+\/?$/i.test(j.bron_url || '') ? j.bron_url : null;
    return { bron: String(j.bron || 'onbekend').slice(0, 40), bronUrl, opgehaald: j.opgehaald, verouderd: j.verouderd === true, dagen };
  } catch {
    return null;
  }
}

/** fix-29: actuele stroomprijzen per uur (kale marktprijs excl. btw), of null als het bestand er (nog) niet is. */
export async function laadStroomprijzen() {
  try {
    const r = await fetch('data/stroomprijzen.json', { cache: 'no-cache' });
    if (!r.ok) return null;
    const j = await r.json();
    const uren = (Array.isArray(j.uren) ? j.uren : [])
      .map((u) => ({ start: new Date(u.start), prijs: u.prijs }))
      .filter((u) => !Number.isNaN(u.start.getTime()) && Number.isFinite(u.prijs) && u.prijs > -2 && u.prijs < 5)
      .sort((a, b) => a.start - b.start);
    if (!uren.length) return null;
    const bronUrl = /^https:\/\/[a-z0-9.-]+\/?$/i.test(j.bron_url || '') ? j.bron_url : null;
    return { bron: String(j.bron || 'onbekend').slice(0, 40), bronUrl, opgehaald: j.opgehaald, verouderd: j.verouderd === true, uren };
  } catch {
    return null;
  }
}

/** fix-40: stroomprijs per dag (kale marktprijs excl. btw). Ontbreekt het bijgewerkte bestand, dan de vaste reeks uit de app; anders null. */
export async function laadStroomhistorie() {
  for (const pad of ['data/stroomhistorie.json', 'data/publiek/stroomhistorie.json']) {
    try {
      const r = await fetch(pad, { cache: 'no-cache' });
      const h = r.ok ? schoneStroomhistorie(await r.json()) : null;
      if (h) return h;
    } catch { /* volgende bestand proberen */ }
  }
  return null;
}

/** fix-29: energiebelasting stroom per kWh incl. btw per jaar (eerste schijf). */
export async function laadEbStroom() {
  const rijen = leesTabel(await haalTekst('data/publiek/energiebelasting_stroom.csv'))
    .map((r) => ({ jaar: Number(r.jaar), tarief: getal(r.eb_kwh_incl_btw) }))
    .filter((r) => Number.isInteger(r.jaar) && r.tarief !== null)
    .sort((a, b) => a.jaar - b.jaar);
  if (!rijen.length) throw new Error('Energiebelasting stroom ontbreekt.');
  const eb = new Map(rijen.map((r) => [r.jaar, r.tarief]));
  const laatste = rijen[rijen.length - 1];
  return (jaar) => eb.get(jaar) ?? (jaar > laatste.jaar ? laatste.tarief : rijen[0].tarief);
}
