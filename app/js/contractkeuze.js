// fix-41: wat had je stroom gekost met een dynamisch contract, naast je huidige contract (zie docs/rekenregels.md).
// Dit bestand rekent alleen. Alle bedragen zijn incl. btw.
import { contractOp, perDag, btwVoet } from './kosten.js';
import { marktKosten } from './dagkosten.js';
import { plusDagen, plusMaanden } from './overzicht.js';

const bekend = (v) => v !== null && v !== undefined;

/**
 * Wanneer op de dag je stroom gebruikt. De marktprijs is bekend als gemiddelde over de normaal- en daluren, maar 's avonds is
 * stroom duurder dan 's middags. De factoren zijn de prijs gewogen met het uurprofiel uit zon.js, gedeeld door het gewone
 * gemiddelde, over alle uurprijzen van 2025 en 2026 (per jaar vrijwel gelijk).
 */
export const GEBRUIK = {
  standaard: { label: 'Gemiddeld gezin', normaal: 1.04, dal: 1.018 },
  overdag: { label: 'Veel overdag thuis', normaal: 0.996, dal: 1.001 },
  avond: { label: "Vooral 's avonds", normaal: 1.094, dal: 1.037 },
};

const VELDEN = { normaal: 2, dal: 2, vast: 100, opslag: 1, dynVast: 100 };
const getal = (v, max) => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 && n <= max ? Math.round(n * 100000) / 100000 : null;
};
export const maxVan = (veld) => VELDEN[veld] ?? 0;

/** Controleert de invoer (uit de opslag of het formulier); null = niet ingevuld. Vaste kosten per maand, tarieven per kWh. */
export function schoneKeuze(v) {
  if (!v || typeof v !== 'object') return null;
  const uit = Object.fromEntries(Object.entries(VELDEN).map(([k, max]) => [k, getal(v[k], max)]));
  uit.inclEb = v.inclEb === true;
  uit.ebJaar = Number.isInteger(v.ebJaar) && v.ebJaar >= 2020 && v.ebJaar <= 2100 ? v.ebJaar : null;
  uit.gebruik = Object.hasOwn(GEBRUIK, v.gebruik) ? v.gebruik : 'standaard';
  return uit;
}

/** Tarief en vaste kosten uit het contract dat vandaag geldt (tabblad Kosten), of null als daar niets bruikbaars staat. */
export function uitContract(contracten, vandaag) {
  const c = contractOp(contracten, vandaag);
  if (!c || c.gemigreerd || !(c.stroomTarief > 0)) return null;
  const metBtw = c.exclBtw ? 1 + btwVoet(vandaag) : 1;
  return {
    leverancier: c.leverancier,
    normaal: getal(c.stroomTarief * metBtw, VELDEN.normaal),
    vast: getal((perDag(c.stroomVastrecht, c.vastPer, vandaag.slice(0, 7)) * metBtw * 365) / 12, VELDEN.vast),
    inclEb: c.inclEb,
    ebJaar: Number((c.van || vandaag).slice(0, 4)),
  };
}

/** Leveringstarief zonder energiebelasting: { normaal, dal }, of null zonder ingevuld tarief. */
export function leveringstarief(k, eb) {
  if (!bekend(k.normaal)) return null;
  const af = k.inclEb ? eb(k.ebJaar) : 0;
  return { normaal: Math.max(0, k.normaal - af), dal: Math.max(0, (k.dal ?? k.normaal) - af) };
}

/** Laatste 12 maanden (tot en met de laatste dag met verbruik en prijs) en elk kalenderjaar met zulke dagen. */
export function vergelijkPeriodes(dagen, stroom, vandaag) {
  const ok = [...dagen.values()].filter((x) => x.datum < vandaag && bekend(x.stroom) && stroom.has(x.datum)).map((x) => x.datum).sort();
  if (!ok.length) return [];
  const tot = ok.at(-1);
  const jaren = [...new Set(ok.map((d) => d.slice(0, 4)))].reverse();
  return [
    { sleutel: 'laatste12', label: 'Laatste 12 maanden', van: plusDagen(plusMaanden(tot, -12), 1), tot },
    ...jaren.map((j) => ({ sleutel: j, label: j, van: `${j}-01-01`, tot: `${j}-12-31` })),
  ];
}

/**
 * Kosten van een periode met een dynamisch contract en met het ingevulde contract. Beide kanten: levering, vaste leveringskosten
 * en energiebelasting. Netbeheer en de vermindering energiebelasting zijn bij elk contract gelijk en blijven weg.
 * Alleen dagen met verbruik én marktprijs tellen mee, aan beide kanten. p: { stroom: Map, eb(jaar), keuze, opslag, vandaag }
 */
export function vergelijkContract(dagen, periode, p) {
  const { keuze } = p;
  const factor = GEBRUIK[keuze.gebruik];
  const tarief = leveringstarief(keuze, p.eb);
  const perDagVast = (v) => ((v ?? 0) * 12) / 365;
  const nul = () => ({ dagen: 0, kwh: 0, markt: 0, opslag: 0, eb: 0, dynVast: 0, levering: 0, vast: 0 });
  const totaal = nul();
  const maanden = new Map();
  let dagenVerbruik = 0; let terug = 0;
  for (const x of [...dagen.values()].sort((a, b) => a.datum.localeCompare(b.datum))) {
    if (x.datum < periode.van || x.datum > periode.tot || x.datum >= p.vandaag || !bekend(x.stroom)) continue;
    dagenVerbruik++;
    const prijs = p.stroom.get(x.datum);
    if (!prijs) continue;
    const jaar = Number(x.datum.slice(0, 4));
    const t = x.terug ?? 0;
    const netto = x.stroom - t;
    const dal = Math.min(x.dal ?? 0, x.stroom);
    const dag = {
      dagen: 1, kwh: netto, markt: marktKosten(x, prijs, factor), opslag: netto * p.opslag,
      eb: (jaar < 2027 ? netto : x.stroom) * p.eb(jaar), dynVast: perDagVast(keuze.dynVast), vast: perDagVast(keuze.vast),
      levering: tarief ? (x.stroom - dal) * tarief.normaal + dal * tarief.dal - t * tarief.normaal : 0,
    };
    terug += t;
    const m = x.datum.slice(0, 7);
    if (!maanden.has(m)) maanden.set(m, nul());
    for (const doel of [totaal, maanden.get(m)]) for (const k of Object.keys(dag)) doel[k] += dag[k];
  }
  const af = (r) => {
    const dynamisch = r.markt + r.opslag + r.eb + r.dynVast;
    const contract = tarief ? r.levering + r.eb + r.vast : null;
    return { ...r, dynamisch, contract, verschil: contract === null ? null : contract - dynamisch };
  };
  const uit = af(totaal);
  return {
    ...uit, dagenVerbruik, terug, tarief,
    perJaar: uit.verschil === null || !uit.dagen ? null : (uit.verschil * 365) / uit.dagen,
    // Leveringstarief (zonder energiebelasting) waarbij beide contracten even duur zijn; zonder eigen vaste kosten: gelijk aan dynamisch.
    omslag: uit.kwh > 0 ? (uit.markt + uit.opslag + uit.dynVast - (bekend(keuze.vast) ? uit.vast : uit.dynVast)) / uit.kwh : null,
    maanden: [...maanden].map(([sleutel, r]) => ({ sleutel, ...af(r) })),
  };
}
