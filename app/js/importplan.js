// fix-38: maandOpbouw: waaruit bestaat het maandtotaal na de import (bestand en overige dagen).
// fix-37: dagen die ook door de P1-meter zijn gemeten: vergelijken en kiezen welke bron telt (nooit optellen).
// fix-36: rekent uit wat een import met de bestaande gegevens doet, vóórdat er iets wordt opgeslagen.
// De app toont dit plan en slaat pas op na een tik op de bevestigingsknop. Dit bestand rekent alleen.

import { controleer, snoei, vandaagNL } from './drager.js';
import { voegSamen } from './import.js';

export const isVoorbeeld = (bron) => /^Voorbeelddata/.test(bron || '');

function deelplan(drager, bestaand, lagen, vervang, vandaag) {
  if (!lagen.some((l) => l.dagen.length)) return null;
  const oud = bestaand.rijen;
  // Voorbeelddata nooit mengen met echte data.
  const voorbeeldWeg = oud.length > 0 && isVoorbeeld(bestaand.bron);
  const vervangt = vervang || voorbeeldWeg;
  let rijen = vervangt ? [] : oud;
  const plan = { nieuw: 0, bijgewerkt: 0, behouden: 0, overgeslagen: 0 };
  for (const l of lagen) {
    const s = voegSamen(rijen, l.dagen, { alleenAanvullen: l.alleenAanvullen });
    rijen = s.dagen;
    plan.nieuw += s.toegevoegd;
    plan.bijgewerkt += s.vervangen;
    if (l.alleenAanvullen) plan.overgeslagen += s.behouden; else plan.behouden += s.behouden;
  }
  const s = snoei(drager, controleer(drager, rijen), vandaag);
  const over = new Set(s.rijen.map((r) => r.datum));
  return {
    ...plan,
    rijen: s.rijen,
    toekomst: s.toekomst,
    leegVooraf: s.leegVooraf,
    vervangt,
    voorbeeldWeg,
    bestaand: oud.length,
    // Dagen die er nu zijn en na de import niet meer (voorbeelddata telt niet als verlies).
    verdwijnt: voorbeeldWeg ? 0 : oud.filter((r) => !over.has(r.datum)).length,
  };
}

/**
 * bestaand: { gas: {rijen, bron}, stroom: {rijen, bron} }
 * gelezen:  { gas: [...], gasAanvullen: [...], stroom: [...] }   (gasAanvullen = uit meterstanden)
 * Geeft { gas, stroom }; null voor een drager die niet in de bestanden zit.
 */
export function maakImportPlan(bestaand, gelezen, vervang = false, vandaag = vandaagNL()) {
  return {
    gas: deelplan('gas', bestaand.gas, [{ dagen: gelezen.gas }, { dagen: gelezen.gasAanvullen, alleenAanvullen: true }], vervang, vandaag),
    stroom: deelplan('stroom', bestaand.stroom, [{ dagen: gelezen.stroom }], vervang, vandaag),
  };
}

const som = (rijen, f) => Math.round(rijen.reduce((t, r) => t + f(r), 0) * 1000) / 1000;
const VERBRUIK = { gas: (r) => r.m3 ?? 0, stroom: (r) => (r.kwh_normaal ?? 0) + (r.kwh_dal ?? 0) };

/**
 * fix-37: dagen die in het bestand én bij de P1-meter voorkomen.
 * p1: { gas: [...], stroom: [...] } uit p1NaarDagen. Geeft per drager null of
 * { dagen, van, tot, bestand, p1 } met het totale verbruik van die dagen volgens beide bronnen.
 */
export function p1Overlap(gelezen, p1) {
  const uit = {};
  for (const d of ['gas', 'stroom']) {
    const meter = new Map(p1[d].map((r) => [r.datum, r]));
    const beide = gelezen[d].filter((r) => meter.has(r.datum)).sort((a, b) => a.datum.localeCompare(b.datum));
    uit[d] = beide.length ? {
      dagen: beide.length,
      van: beide[0].datum,
      tot: beide.at(-1).datum,
      bestand: som(beide, VERBRUIK[d]),
      p1: som(beide.map((r) => meter.get(r.datum)), VERBRUIK[d]),
    } : null;
  }
  return uit;
}

/** fix-37: past de keuze toe. 'p1' = op overlappende dagen telt de P1-meting, anders het bestand. */
export function metP1Keuze(gelezen, p1, keuze) {
  if (keuze !== 'p1') return gelezen;
  const kies = (d) => {
    const meter = new Map(p1[d].map((r) => [r.datum, r]));
    return gelezen[d].map((r) => meter.get(r.datum) || r);
  };
  return { ...gelezen, gas: kies('gas'), stroom: kies('stroom') };
}

/**
 * fix-38: het totaal van de laatste maand van het bestand, na de import.
 * rijen = alle dagen na de import, gelezen = dagen uit het bestand.
 * Geeft { maand, totaal, uitBestand, dagenBestand, anders: [{datum, verbruik}] } of null.
 */
export function maandOpbouw(drager, rijen, gelezen) {
  if (!gelezen.length) return null;
  const inBestand = new Set(gelezen.map((r) => r.datum));
  const over = rijen.filter((r) => inBestand.has(r.datum));
  if (!over.length) return null;
  const maand = over.at(-1).datum.slice(0, 7);
  const f = VERBRUIK[drager];
  const inMaand = rijen.filter((r) => r.datum.startsWith(maand));
  const uitBestand = inMaand.filter((r) => inBestand.has(r.datum));
  return {
    maand,
    totaal: som(inMaand, f),
    uitBestand: som(uitBestand, f),
    dagenBestand: uitBestand.length,
    anders: inMaand.filter((r) => !inBestand.has(r.datum)).map((r) => ({ datum: r.datum, verbruik: f(r) })),
  };
}
