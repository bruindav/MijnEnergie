// fix-37: snoei laat ook vandaag weg: die dag is nog niet voorbij en zou anders onvolledig blijven staan.
// fix-6: energiedragers (gas en stroom). Elke drager heeft een eigen dataset in de opslag.
// Voor de grafieken en tabellen wordt een dag omgezet naar een gemeenschappelijke weergave
// waarin het veld "m3" het verbruik in de eenheid van de drager is (m³ of kWh) en
// "m3_dag"/"m3_nacht" de twee deelregisters (gas: dag/nacht, stroom: normaal/dal).

import { verrijk, kaleRijen, controleerRijen, geldigeDatum } from './data.js';

export const DRAGERS = {
  gas: {
    naam: 'gas', titel: 'Gas', dataset: 'gas_dagen', eenheid: 'm³',
    verbruik: 'Gasverbruik', deel: ['dag', 'nacht'], weer: true, kosten: true,
  },
  stroom: {
    naam: 'stroom', titel: 'Stroom', dataset: 'stroom_dagen', eenheid: 'kWh',
    verbruik: 'Stroomverbruik', deel: ['normaal', 'dal'], weer: false, kosten: false,
  },
};

export const STROOM_VELDEN = ['kwh_normaal', 'kwh_dal', 'terug_normaal', 'terug_dal', 'geschat', 'temp_gem', 'temp_min', 'temp_max'];
const MAX_RIJEN = 40000;

function getal(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/** Controleert stroomrijen (uit opslag, backup of import). Gooit bij ongeldige invoer. */
export function controleerStroomRijen(rijen) {
  if (!Array.isArray(rijen) || rijen.length > MAX_RIJEN) throw new Error('Geen geldige lijst met stroomdagen.');
  const per = new Map();
  for (const r of rijen) {
    if (!r || typeof r !== 'object' || !geldigeDatum(String(r.datum))) continue;
    const uit = { datum: String(r.datum) };
    for (const k of STROOM_VELDEN) {
      const v = getal(r[k]);
      uit[k] = v !== null && Math.abs(v) <= 100000 ? v : null;
    }
    if (uit.kwh_normaal === null && uit.kwh_dal === null) continue;
    for (const k of ['kwh_normaal', 'kwh_dal', 'terug_normaal', 'terug_dal']) if (uit[k] !== null && uit[k] < 0) uit[k] = null;
    per.set(uit.datum, uit);
  }
  if (!per.size) throw new Error('Geen geldige stroomdagen gevonden.');
  return [...per.values()].sort((a, b) => a.datum.localeCompare(b.datum));
}

/** Gecontroleerde, kale rijen per drager (voor opslag en backup). */
export function controleer(drager, rijen) {
  if (drager === 'gas') return kaleRijen(controleerRijen(rijen).dagen);
  return controleerStroomRijen(rijen);
}

/** Rijen van een drager naar de gemeenschappelijke weergave (met jaar, maand, week, graaddagen). */
export function naarWeergave(drager, rijen) {
  if (drager === 'gas') return verrijk(rijen.map((r) => ({ ...r })));
  return verrijk(rijen.map((r) => {
    const n = r.kwh_normaal ?? 0;
    const d = r.kwh_dal ?? 0;
    const tn = r.terug_normaal ?? 0;
    const td = r.terug_dal ?? 0;
    return {
      datum: r.datum,
      m3: n + d,
      m3_dag: r.kwh_normaal,
      m3_nacht: r.kwh_dal,
      terug: tn + td,
      euro: null,
      temp_gem: r.temp_gem ?? null,
      temp_min: r.temp_min ?? null,
      temp_max: r.temp_max ?? null,
      geschat_uren: r.geschat ? 1 : 0,
    };
  }));
}

// fix-13: dagen in de toekomst (sommige exports lopen door tot het eind van het jaar) en lege dagen
// vóór het eerste verbruik tellen niet mee. Anders lijkt een jaar volledig en mislukt het ophalen van temperaturen.
const gebruik = (drager, r) => (drager === 'gas'
  ? (r.m3 || 0) + (r.euro || 0)
  : (r.kwh_normaal || 0) + (r.kwh_dal || 0) + (r.terug_normaal || 0) + (r.terug_dal || 0));

export function vandaagNL() {
  return new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Amsterdam' });
}

/** Haalt vandaag, toekomstige dagen en lege dagen vóór het eerste verbruik weg. Geeft {rijen, toekomst, leegVooraf}. */
export function snoei(drager, rijen, vandaag = vandaagNL()) {
  const tot = rijen.filter((r) => r.datum < vandaag);
  const eerste = tot.findIndex((r) => gebruik(drager, r) > 0);
  const uit = eerste < 0 ? [] : tot.slice(eerste);
  return { rijen: uit, toekomst: rijen.length - tot.length, leegVooraf: tot.length - uit.length };
}
