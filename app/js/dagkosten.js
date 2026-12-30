// fix-41: marktKosten apart, ook gebruikt door contractkeuze.js.
// fix-40: stroom- en gaskosten per dag voor het overzicht: marktprijs en totaalprijs (zie docs/rekenregels.md).
// Dit bestand rekent alleen. Alle bedragen zijn incl. btw.
import { btwVoet } from './kosten.js';

const bekend = (v) => v !== null && v !== undefined;
const DAG_RE = /^\d{4}-\d{2}-\d{2}$/;
const geldig = (v) => Number.isFinite(v) && v > -2 && v < 5;

/** Leest de stroomprijzen per dag: { dagen: { datum: [gemiddeld, normaaluren of null, daluren] } } in €/kWh excl. btw. */
export function schoneStroomhistorie(j) {
  const per = new Map();
  if (!j || typeof j.dagen !== 'object' || !j.dagen) return null;
  for (const [d, p] of Object.entries(j.dagen)) {
    if (!DAG_RE.test(d) || !Array.isArray(p) || !geldig(p[0])) continue;
    per.set(d, { gem: p[0], normaal: geldig(p[1]) ? p[1] : p[0], dal: geldig(p[2]) ? p[2] : p[0] });
  }
  return per.size ? { bron: String(j.bron || 'onbekend').slice(0, 60), per } : null;
}

/** Kosten van een dag tegen de marktprijs, incl. btw. factor: opslag of korting op de gemiddelde prijs in normaal- en daluren (contractkeuze.js). */
export function marktKosten(x, prijs, factor = { normaal: 1, dal: 1 }) {
  const dal = bekend(x.dal) ? Math.min(x.dal, x.stroom) : null;
  const kaal = (dal === null ? x.stroom * prijs.gem * factor.normaal : (x.stroom - dal) * prijs.normaal * factor.normaal + dal * prijs.dal * factor.dal)
    - (x.terug ?? 0) * prijs.gem;
  return kaal * (1 + btwVoet(x.datum));
}

/**
 * Vult stroomEuro, stroomTotaal en gasTotaal in op de dagrijen van overzicht.js (wijzigt dagen).
 * p: { stroom: Map uit schoneStroomhistorie of null, opslagStroom, opslagGas, ebStroom(jaar), ebGas(jaar) }; eb-functies mogen null zijn.
 */
export function vulKosten(dagen, p) {
  for (const x of dagen.values()) {
    const jaar = Number(x.datum.slice(0, 4));
    const prijs = p.stroom?.get(x.datum);
    if (prijs && bekend(x.stroom)) {
      const terug = x.terug ?? 0;
      x.stroomEuro = marktKosten(x, prijs);
      if (p.ebStroom) {
        const netto = x.stroom - terug;
        // Tot 2027 wordt teruglevering ook met de energiebelasting verrekend (saldering).
        x.stroomTotaal = x.stroomEuro + netto * p.opslagStroom + (jaar < 2027 ? netto : x.stroom) * p.ebStroom(jaar);
      }
    }
    if (p.ebGas && bekend(x.euro) && bekend(x.gas)) x.gasTotaal = x.euro + x.gas * (p.opslagGas + p.ebGas(jaar));
  }
  return dagen;
}
