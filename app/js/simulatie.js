// fix-17: tabblad Simulatie: wat kost energie met een hybride warmtepomp en hoe snel verdien je die terug?
// fix-17 (3): stroomverbruik via SCOP of kWh per jaar; types vergelijken (vergelijkTypes).
// fix-17 (2): besparing alleen op stookgas; warm water en koken (basis) instelbaar, eigen stroomprijs mogelijk.
// Rekent met het eigen verbruik en de contracten van het adres (kosten.js); zie docs/rekenregels.md, "Simulatie".
import { kostenPerMaand, stroomPrijsPerKwh } from './kosten.js';

/** Energie-inhoud van aardgas (Groningen-kwaliteit, bovenwaarde): kWh per m³. */
export const KWH_PER_M3 = 9.769;

export const STANDAARD_SIMULATIE = {
  besparing: 70, // % minder stookgas (gas voor verwarming)
  basisVan: 5, basisTot: 7, // maanden (1-12) waarin alleen warm water en koken gas gebruiken (mei t/m juli)
  basisEigen: null, // eigen m³ per dag voor warm water en koken; null = uit de maanden
  stroomPrijs: null, // eigen € per kWh incl. alles; null = uit het contract
  stroomVia: 'scop', // 'scop' of 'kwh' (opgegeven stroomverbruik per jaar)
  kwhJaar: 1500, // kWh stroom per jaar voor de warmtepomp (als stroomVia = 'kwh')
  scop: 3.5, // seizoensrendement warmtepomp (kWh warmte per kWh stroom)
  rendement: 90, // % rendement van de cv-ketel (bovenwaarde)
  investering: 5000, // € incl. btw en installatie
  subsidie: 1000, // € ISDE (schatting; exact bedrag hangt af van de meldcode)
  onderhoud: 0, // € extra per jaar
};

const GRENZEN = {
  besparing: [0, 100], basisVan: [1, 12], basisTot: [1, 12], basisEigen: [0, 20], stroomPrijs: [0, 5], kwhJaar: [0, 30000], scop: [1, 8], rendement: [50, 110], investering: [0, 100000], subsidie: [0, 100000], onderhoud: [0, 5000],
};

/** Controleert de instellingen; ongeldige waarden worden de standaardwaarde. */
export function schoneSimulatie(s) {
  const uit = { ...STANDAARD_SIMULATIE };
  if (!s || typeof s !== 'object') return uit;
  for (const [veld, [min, max]] of Object.entries(GRENZEN)) {
    const n = Number(s[veld]);
    if (s[veld] !== null && s[veld] !== undefined && s[veld] !== '' && Number.isFinite(n) && n >= min && n <= max) uit[veld] = n;
  }
  uit.stroomVia = s.stroomVia === 'kwh' ? 'kwh' : 'scop';
  uit.basisVan = Math.round(uit.basisVan); uit.basisTot = Math.round(uit.basisTot);
  return uit;
}

/** kWh stroom die de warmtepomp gebruikt voor de warmte van 1 m³ bespaard gas. */
export const kwhPerBespaardeM3 = (inst) => (KWH_PER_M3 * inst.rendement / 100) / inst.scop;

const plusDagen = (datum, n) => {
  const d = new Date(`${datum}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10);
};

/** Keuzes voor de referentieperiode: de laatste 12 maanden met gasdata en elk jaar met gasdata. */
export function referentiePeriodes(gas) {
  if (!gas.length) return [];
  const laatste = gas[gas.length - 1].datum;
  const uit = [{ sleutel: 'laatste12', label: 'Laatste 12 maanden', van: plusDagen(laatste, -364), tot: laatste }];
  for (const jaar of [...new Set(gas.map((d) => d.datum.slice(0, 4)))].reverse()) {
    uit.push({ sleutel: jaar, label: jaar, van: `${jaar}-01-01`, tot: `${jaar}-12-31` });
  }
  return uit;
}

/** Valt maand m (1-12) in de reeks van..tot (mag over de jaarwisseling, bv. 11 t/m 2)? */
const inMaanden = (m, van, tot) => (van <= tot ? m >= van && m <= tot : m >= van || m <= tot);

/**
 * Gas voor warm water en koken per dag. Eigen waarde, of het gemiddelde per dag in de gekozen maanden
 * (eerst binnen de periode, anders uit alle gasdata). Geeft { m3, dagen, bron } of null.
 */
export function basisPerDag(gasPeriode, gasAlles, sim) {
  if (sim.basisEigen !== null) return { m3: sim.basisEigen, dagen: 0, bron: 'eigen' };
  for (const [lijst, bron] of [[gasPeriode, 'periode'], [gasAlles, 'alles']]) {
    const dagen = lijst.filter((d) => d.m3 !== null && d.m3 !== undefined && inMaanden(Number(d.datum.slice(5, 7)), sim.basisVan, sim.basisTot));
    if (dagen.length >= 14) return { m3: dagen.reduce((a, d) => a + d.m3, 0) / dagen.length, dagen: dagen.length, bron };
  }
  return null;
}

/**
 * Simulatie over een periode.
 *  data: { gas: gasrijen (weergave), stroom: kale stroomrijen }
 *  t, kostInst: zoals kostenPerMaand in kosten.js
 *  sim: schoneSimulatie()
 * Gas: per dag is stookgas = verbruik − basis (warm water en koken, nooit minder dan 0); daarvan besparing% minder m³
 * (en marktprijskosten naar rato); vaste kosten en netbeheer gas blijven (de ketel blijft).
 * Stroom: bespaarde m³ × kwhPerBespaardeM3 extra, tegen de kWh-prijs van die dag (stroomPrijsPerKwh).
 */
export function simuleer({ gas, stroom }, periode, t, kostInst, sim) {
  const binnen = (d) => d.datum >= periode.van && d.datum <= periode.tot;
  const gasP = gas.filter(binnen);
  const stroomP = stroom.filter(binnen);
  const basis = basisPerDag(gasP, gas, sim);
  const b = basis ? basis.m3 : 0;
  const bespaardOp = (d) => (d.m3 ? Math.max(0, d.m3 - b) * sim.besparing / 100 : 0);
  const gasSim = gasP.map((d) => {
    if (!d.m3) return d;
    const f = 1 - bespaardOp(d) / d.m3;
    return { ...d, m3: d.m3 * f, euro: d.euro === null || d.euro === undefined ? d.euro : d.euro * f };
  });
  const huidig = kostenPerMaand({ gas: gasP, stroom: stroomP }, t, kostInst, 'samen');
  const gasNu = kostenPerMaand({ gas: gasP, stroom: [] }, t, kostInst, 'gas');
  const gasNieuw = kostenPerMaand({ gas: gasSim, stroom: [] }, t, kostInst, 'gas');
  const dagen = new Set(gasP.map((d) => d.datum)).size;
  const factor = dagen ? 365 / dagen : 0;
  const bespaardTotaal = gasP.reduce((a, d) => a + bespaardOp(d), 0);
  // Met een opgegeven kWh per jaar wordt die stroom verdeeld naar rato van het bespaarde gas per dag.
  const perKwh = sim.stroomVia === 'kwh' ? (bespaardTotaal > 0 ? sim.kwhJaar / (bespaardTotaal * factor) : 0) : kwhPerBespaardeM3(sim);

  const maanden = new Map();
  const maand = (m) => {
    if (!maanden.has(m)) maanden.set(m, { maand: m, sleutel: m, nu: 0, nieuw: 0, gasNu: 0, gasNieuw: 0, m3Nu: 0, m3Nieuw: 0, extraKwh: 0, extraStroom: 0, dagen: 0 });
    return maanden.get(m);
  };
  for (const r of huidig) { const m = maand(r.maand); m.nu = r.totaal; m.dagen = r.dagen; }
  for (const r of gasNu) { const m = maand(r.maand); m.gasNu = r.totaal; m.m3Nu = r.m3; }
  for (const r of gasNieuw) { const m = maand(r.maand); m.gasNieuw = r.totaal; m.m3Nieuw = r.m3; }
  let zonderStroomContract = 0;
  for (const d of gasP) {
    const bespaard = bespaardOp(d);
    if (bespaard <= 0) continue;
    const kwh = bespaard * perKwh;
    const p = sim.stroomPrijs !== null ? { prijs: sim.stroomPrijs, metContract: true } : stroomPrijsPerKwh(t, kostInst, d.datum);
    if (!p.metContract) zonderStroomContract++;
    const m = maand(d.datum.slice(0, 7));
    m.extraKwh += kwh; m.extraStroom += kwh * p.prijs;
  }
  const rijen = [...maanden.values()].sort((a, b) => a.maand.localeCompare(b.maand)).map((m) => {
    const nieuw = m.nu - m.gasNu + m.gasNieuw + m.extraStroom;
    return { ...m, nieuw, verschil: m.nu - nieuw };
  });
  const som = (veld) => rijen.reduce((a, r) => a + r[veld], 0);
  const totaal = { nu: som('nu'), nieuw: som('nieuw'), m3Nu: som('m3Nu'), m3Nieuw: som('m3Nieuw'), extraKwh: som('extraKwh'), extraStroom: som('extraStroom'), gasNu: som('gasNu'), gasNieuw: som('gasNieuw') };
  const jaar = Object.fromEntries(Object.entries(totaal).map(([k, v]) => [k, v * factor]));
  const jaarBesparing = jaar.nu - jaar.nieuw;
  const netto = Math.max(0, sim.investering - sim.subsidie);
  const perJaar = jaarBesparing - sim.onderhoud;
  return {
    rijen, totaal, jaar, dagen, factor, perKwh,
    scopEffectief: perKwh > 0 ? (KWH_PER_M3 * sim.rendement / 100) / perKwh : null, jaarBesparing, netto, perJaar,
    terugverdientijd: perJaar > 0 ? netto / perJaar : null,
    gasZonderKosten: gasNu.reduce((a, r) => a + r.gasZonderKosten, 0),
    zonderStroomContract,
    heeftStroom: stroomP.length > 0,
    basis,
    stookM3: gasP.reduce((a, d) => a + (d.m3 ? Math.max(0, d.m3 - b) : 0), 0) * factor,
    gemStroomPrijs: totaal.extraKwh > 0 ? totaal.extraStroom / totaal.extraKwh : null,
  };
}

/** Cumulatief resultaat per jaar na de investering (jaar 0 = −netto investering). */
export function terugverdienLijn(res, jaren) {
  return Array.from({ length: jaren + 1 }, (_, j) => ({ jaar: j, saldo: -res.netto + res.perJaar * j }));
}

// ---------- fix-17: types vergelijken ----------
/** Velden die per warmtepomptype verschillen; de rest (periode, basis, stroomprijs, rendement ketel) is gedeeld. */
export const TYPE_VELDEN = ['besparing', 'stroomVia', 'scop', 'kwhJaar', 'investering', 'subsidie', 'onderhoud'];
export const MAX_TYPES = 8;

export function schoonType(t) {
  if (!t || typeof t !== 'object') return null;
  const naam = String(t.naam ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 40);
  if (!naam) return null;
  const s = schoneSimulatie(t);
  return { naam, ...Object.fromEntries(TYPE_VELDEN.map((v) => [v, s[v]])) };
}
export const schoneTypes = (lijst) => (Array.isArray(lijst) ? lijst.slice(0, MAX_TYPES).map(schoonType).filter(Boolean) : []);
