// fix-17: tabblad Simulatie: wat kost energie met een hybride warmtepomp en hoe snel verdien je die terug?
// Rekent met het eigen verbruik en de contracten van het adres (kosten.js); zie docs/rekenregels.md, "Simulatie".
import { kostenPerMaand, stroomPrijsPerKwh } from './kosten.js';

/** Energie-inhoud van aardgas (Groningen-kwaliteit, bovenwaarde): kWh per m³. */
export const KWH_PER_M3 = 9.769;

export const STANDAARD_SIMULATIE = {
  besparing: 70, // % minder gas
  scop: 3.5, // seizoensrendement warmtepomp (kWh warmte per kWh stroom)
  rendement: 90, // % rendement van de cv-ketel (bovenwaarde)
  investering: 5000, // € incl. btw en installatie
  subsidie: 1000, // € ISDE (schatting; exact bedrag hangt af van de meldcode)
  onderhoud: 0, // € extra per jaar
};

const GRENZEN = {
  besparing: [0, 100], scop: [1, 8], rendement: [50, 110], investering: [0, 100000], subsidie: [0, 100000], onderhoud: [0, 5000],
};

/** Controleert de instellingen; ongeldige waarden worden de standaardwaarde. */
export function schoneSimulatie(s) {
  const uit = { ...STANDAARD_SIMULATIE };
  if (!s || typeof s !== 'object') return uit;
  for (const [veld, [min, max]] of Object.entries(GRENZEN)) {
    const n = Number(s[veld]);
    if (s[veld] !== null && s[veld] !== '' && Number.isFinite(n) && n >= min && n <= max) uit[veld] = n;
  }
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

/**
 * Schat welk deel van het gas naar verwarming gaat: het gemiddelde verbruik op warme dagen (≥ 16 °C)
 * is warm water en koken; de rest is stookgas. Geeft null zonder genoeg warme dagen met temperatuur.
 */
export function stookAandeel(gas) {
  const warm = gas.filter((d) => d.temp_gem !== null && d.temp_gem !== undefined && d.temp_gem >= 16 && d.m3 !== null);
  if (warm.length < 20 || !gas.length) return null;
  const basisPerDag = warm.reduce((a, d) => a + d.m3, 0) / warm.length;
  const totaal = gas.reduce((a, d) => a + (d.m3 || 0), 0);
  if (totaal <= 0) return null;
  return Math.max(0, Math.min(1, (totaal - basisPerDag * gas.length) / totaal));
}

/**
 * Simulatie over een periode.
 *  data: { gas: gasrijen (weergave), stroom: kale stroomrijen }
 *  t, kostInst: zoals kostenPerMaand in kosten.js
 *  sim: schoneSimulatie()
 * Gas: elke dag besparing% minder m³ (en marktprijskosten); vaste kosten en netbeheer gas blijven (de ketel blijft).
 * Stroom: bespaarde m³ × kwhPerBespaardeM3 extra, tegen de kWh-prijs van die dag (stroomPrijsPerKwh).
 */
export function simuleer({ gas, stroom }, periode, t, kostInst, sim) {
  const binnen = (d) => d.datum >= periode.van && d.datum <= periode.tot;
  const gasP = gas.filter(binnen);
  const stroomP = stroom.filter(binnen);
  const f = 1 - sim.besparing / 100;
  const gasSim = gasP.map((d) => ({ ...d, m3: d.m3 === null ? null : d.m3 * f, euro: d.euro === null || d.euro === undefined ? d.euro : d.euro * f }));
  const huidig = kostenPerMaand({ gas: gasP, stroom: stroomP }, t, kostInst, 'samen');
  const gasNu = kostenPerMaand({ gas: gasP, stroom: [] }, t, kostInst, 'gas');
  const gasNieuw = kostenPerMaand({ gas: gasSim, stroom: [] }, t, kostInst, 'gas');
  const perKwh = kwhPerBespaardeM3(sim);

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
    const bespaard = (d.m3 || 0) * (1 - f);
    if (bespaard <= 0) continue;
    const kwh = bespaard * perKwh;
    const p = stroomPrijsPerKwh(t, kostInst, d.datum);
    if (!p.metContract) zonderStroomContract++;
    const m = maand(d.datum.slice(0, 7));
    m.extraKwh += kwh; m.extraStroom += kwh * p.prijs;
  }
  const rijen = [...maanden.values()].sort((a, b) => a.maand.localeCompare(b.maand)).map((m) => {
    const nieuw = m.nu - m.gasNu + m.gasNieuw + m.extraStroom;
    return { ...m, nieuw, verschil: m.nu - nieuw };
  });
  const som = (veld) => rijen.reduce((a, r) => a + r[veld], 0);
  const dagen = new Set(gasP.map((d) => d.datum)).size;
  const factor = dagen ? 365 / dagen : 0;
  const totaal = { nu: som('nu'), nieuw: som('nieuw'), m3Nu: som('m3Nu'), m3Nieuw: som('m3Nieuw'), extraKwh: som('extraKwh'), extraStroom: som('extraStroom'), gasNu: som('gasNu'), gasNieuw: som('gasNieuw') };
  const jaar = Object.fromEntries(Object.entries(totaal).map(([k, v]) => [k, v * factor]));
  const jaarBesparing = jaar.nu - jaar.nieuw;
  const netto = Math.max(0, sim.investering - sim.subsidie);
  const perJaar = jaarBesparing - sim.onderhoud;
  return {
    rijen, totaal, jaar, dagen, factor, jaarBesparing, netto, perJaar,
    terugverdientijd: perJaar > 0 ? netto / perJaar : null,
    gasZonderKosten: gasNu.reduce((a, r) => a + r.gasZonderKosten, 0),
    zonderStroomContract,
    heeftStroom: stroomP.length > 0,
    stook: stookAandeel(gasP),
  };
}

/** Cumulatief resultaat per jaar na de investering (jaar 0 = −netto investering). */
export function terugverdienLijn(res, jaren) {
  return Array.from({ length: jaren + 1 }, (_, j) => ({ jaar: j, saldo: -res.netto + res.perJaar * j }));
}
