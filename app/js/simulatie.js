// fix-26: offerte: gas- en stroomprijs uit de offerte; geclaimde gas- en stroomkosten in euro's en controles op die prijzen.
// fix-25: weersafhankelijke aanvoer (stooklijn) en COP per dag uit de buitentemperatuur.
// fix-24: aanvoertemperatuur: SCOP volgt uit de aanvoertemperatuur (lineair tussen SCOP bij 35 en 55 °C).
// fix-23: offerte toetsen: offertegegevens naast de simulatie met eigen verbruik en prijzen (toetsOfferte, maxDekking).
// fix-17: tabblad Simulatie: wat kost energie met een hybride warmtepomp en hoe snel verdien je die terug?
// fix-17 (3): stroomverbruik via SCOP of kWh per jaar; types vergelijken.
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
  stroomVia: 'aanvoer', // fix-24: 'aanvoer' (SCOP uit aanvoertemperatuur), 'scop' (zelf opgegeven) of 'kwh' (stroomverbruik per jaar)
  aanvoer: 39, // fix-24: aanvoertemperatuur cv-water (°C)
  scop35: 4.7, scop55: 3.5, // fix-24: SCOP bij 35 en 55 °C aanvoer (datasheet, gemiddeld klimaat)
  aanvoerSoort: 'vast', // fix-25: 'vast' (ketel op vaste aanvoertemperatuur) of 'weer' (stooklijn, weersafhankelijk)
  stooklijnKoud: 55, // fix-25: aanvoer (°C) bij −10 °C buiten
  stooklijnWarm: 30, // fix-25: aanvoer (°C) bij +15 °C buiten
  kwhJaar: 1500, // kWh stroom per jaar voor de warmtepomp (als stroomVia = 'kwh')
  scop: 3.5, // seizoensrendement warmtepomp (kWh warmte per kWh stroom)
  rendement: 90, // % rendement van de cv-ketel (bovenwaarde)
  investering: 5000, // € incl. btw en installatie
  subsidie: 1000, // € ISDE (schatting; exact bedrag hangt af van de meldcode)
  onderhoud: 0, // € extra per jaar
};

const GRENZEN = {
  besparing: [0, 100], basisVan: [1, 12], basisTot: [1, 12], basisEigen: [0, 20], stroomPrijs: [0, 5], kwhJaar: [0, 30000], scop: [1, 8], aanvoer: [25, 65], scop35: [1, 8], scop55: [1, 8], stooklijnKoud: [25, 75], stooklijnWarm: [20, 65], rendement: [50, 110], investering: [0, 100000], subsidie: [0, 100000], onderhoud: [0, 5000],
};

/** Controleert de instellingen; ongeldige waarden worden de standaardwaarde. */
export function schoneSimulatie(s) {
  const uit = { ...STANDAARD_SIMULATIE };
  if (!s || typeof s !== 'object') return uit;
  for (const [veld, [min, max]] of Object.entries(GRENZEN)) {
    const n = Number(s[veld]);
    if (s[veld] !== null && s[veld] !== undefined && s[veld] !== '' && Number.isFinite(n) && n >= min && n <= max) uit[veld] = n;
  }
  uit.stroomVia = ['kwh', 'scop', 'aanvoer'].includes(s.stroomVia) ? s.stroomVia : 'aanvoer';
  // fix-24: oude instellingen met de oude standaard-SCOP (3,5) en nog geen aanvoertemperatuur gaan over op 'aanvoer'
  if (s.stroomVia === 'scop' && Number(s.scop) === 3.5 && s.aanvoer === undefined) uit.stroomVia = 'aanvoer';
  uit.aanvoerSoort = s.aanvoerSoort === 'weer' ? 'weer' : 'vast'; // fix-25
  uit.basisVan = Math.round(uit.basisVan); uit.basisTot = Math.round(uit.basisTot);
  return uit;
}

/** kWh stroom die de warmtepomp gebruikt voor de warmte van 1 m³ bespaard gas. */
/**
 * fix-24: SCOP bij een aanvoertemperatuur: lineair door (35 °C, scop35) en (55 °C, scop55), begrensd op 1..8.
 * Vuistregel: elke graad lagere aanvoer geeft ruwweg 2 à 3% hogere SCOP.
 */
export function scopUitAanvoer(inst, aanvoer = inst.aanvoer) {
  const v = inst.scop35 + (inst.scop55 - inst.scop35) * (aanvoer - 35) / 20;
  return Math.min(8, Math.max(1, Math.round(v * 100) / 100));
}
/** fix-24: de SCOP waarmee gerekend wordt (zelf opgegeven of uit de aanvoertemperatuur). */
export const effectieveScop = (inst) => (inst.stroomVia === 'aanvoer' ? scopUitAanvoer(inst) : inst.scop);
// ---------- fix-25: COP per dag ----------
/** Buitentemperatuur (°C) waarbij de COP per dag gelijk is aan de seizoens-SCOP van het datablad. */
export const T_REF = 5;
/** fix-25: aanvoertemperatuur op een dag: vast, of op de stooklijn tussen −10 °C en +15 °C buiten (daarbuiten vlak). */
export function aanvoerOpDag(inst, buiten) {
  if (inst.aanvoerSoort !== 'weer') return inst.aanvoer;
  const t = Math.min(15, Math.max(-10, buiten ?? T_REF));
  return inst.stooklijnKoud + (inst.stooklijnWarm - inst.stooklijnKoud) * (t + 10) / 25;
}
/**
 * fix-25: COP op een dag. De SCOP bij die aanvoertemperatuur (datablad), gecorrigeerd voor de buitentemperatuur
 * met de verhouding van het Carnot-rendement: condensor 5 K boven de aanvoer, verdamper 5 K onder de buitenlucht.
 * Zonder buitentemperatuur: de SCOP bij de aanvoer op T_REF.
 */
export function copOpDag(inst, buiten) {
  const aanvoer = aanvoerOpDag(inst, buiten);
  const scop = scopUitAanvoer(inst, aanvoer);
  if (buiten === null || buiten === undefined) return { cop: scop, aanvoer };
  const heet = aanvoer + 5; // °C; in een verschil vallen de 273,15 K weg
  const factor = (heet - (T_REF - 5)) / Math.max(5, heet - (buiten - 5));
  return { cop: Math.min(8, Math.max(1, scop * factor)), aanvoer };
}

export const kwhPerBespaardeM3 = (inst) => (KWH_PER_M3 * inst.rendement / 100) / effectieveScop(inst);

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
  const perKwhVast = sim.stroomVia === 'kwh' ? (bespaardTotaal > 0 ? sim.kwhJaar / (bespaardTotaal * factor) : 0) : kwhPerBespaardeM3(sim);
  // fix-25: bij 'aanvoer' een COP per dag uit de buitentemperatuur (en de stooklijn)
  const perDag = sim.stroomVia === 'aanvoer';
  const warmtePerM3 = KWH_PER_M3 * sim.rendement / 100;
  let dagenMetTemp = 0; let aanvoerGewogen = 0;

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
    let kwh = bespaard * perKwhVast;
    if (perDag) {
      const heeftTemp = d.temp_gem !== null && d.temp_gem !== undefined;
      const { cop, aanvoer } = copOpDag(sim, heeftTemp ? d.temp_gem : null);
      if (heeftTemp) dagenMetTemp++;
      kwh = bespaard * warmtePerM3 / cop;
      aanvoerGewogen += aanvoer * bespaard;
    }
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
  const perKwh = perDag ? (bespaardTotaal > 0 ? totaal.extraKwh / bespaardTotaal : kwhPerBespaardeM3(sim)) : perKwhVast; // fix-25
  const netto = Math.max(0, sim.investering - sim.subsidie);
  const perJaar = jaarBesparing - sim.onderhoud;
  return {
    rijen, totaal, jaar, dagen, factor, perKwh,
    dagenMetTemp, gemAanvoer: perDag && bespaardTotaal > 0 ? aanvoerGewogen / bespaardTotaal : null, // fix-25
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
export const TYPE_VELDEN = ['besparing', 'stroomVia', 'scop', 'aanvoer', 'scop35', 'scop55', 'aanvoerSoort', 'stooklijnKoud', 'stooklijnWarm', 'kwhJaar', 'investering', 'subsidie', 'onderhoud'];
export const MAX_TYPES = 8;

export function schoonType(t) {
  if (!t || typeof t !== 'object') return null;
  const naam = String(t.naam ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 40);
  if (!naam) return null;
  const s = schoneSimulatie(t);
  return { naam, ...Object.fromEntries(TYPE_VELDEN.map((v) => [v, s[v]])) };
}
export const schoneTypes = (lijst) => (Array.isArray(lijst) ? lijst.slice(0, MAX_TYPES).map(schoonType).filter(Boolean) : []);

// ---------- fix-23: offerte toetsen ----------
/** Gegevens uit een offerte. Alles optioneel (null = niet genoemd). Alleen in de browser bewaard, nooit naam of adres. */
export const LEGE_OFFERTE = {
  naam: '', // merk en type, bijv. "Merk X 4,5 kW"
  vermogen: null, // kW (thermisch vermogen warmtepomp)
  prijs: null, // € incl. btw en installatie
  subsidie: null, // € ISDE
  onderhoud: null, // € per jaar (bijv. serviceplan)
  gasNu: null, // m³ gas per jaar waarmee de offerte rekent (jouw verbruik volgens de offerte)
  m3Claim: null, // m³ gas minder per jaar volgens de offerte
  euroClaim: null, // € besparing per jaar volgens de offerte
  tvtClaim: null, // terugverdientijd in jaren volgens de offerte
  kwhClaim: null, // kWh stroom per jaar voor de warmtepomp volgens de offerte
  scopClaim: null, // SCOP volgens de offerte
  gasprijsClaim: null, // fix-26: € per m³ waarmee de offerte rekent
  stroomprijsClaim: null, // fix-26: € per kWh waarmee de offerte rekent
};
const OFFERTE_GRENZEN = {
  vermogen: [0.5, 50], prijs: [0, 100000], subsidie: [0, 100000], onderhoud: [0, 5000], gasNu: [1, 20000],
  m3Claim: [0, 20000], euroClaim: [0, 20000], tvtClaim: [0, 100], kwhClaim: [0, 30000], scopClaim: [1, 8], gasprijsClaim: [0, 10], stroomprijsClaim: [0, 5],
};

export function schoneOfferte(o) {
  const uit = { ...LEGE_OFFERTE };
  if (!o || typeof o !== 'object') return uit;
  uit.naam = String(o.naam ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 60);
  for (const [veld, [min, max]] of Object.entries(OFFERTE_GRENZEN)) {
    const n = Number(o[veld]);
    if (o[veld] !== null && o[veld] !== undefined && o[veld] !== '' && Number.isFinite(n) && n >= min && n <= max) uit[veld] = n;
  }
  return uit;
}
/**
 * fix-26: wat de offerte in euro's zegt over gas en stroom (alleen als de prijzen in de offerte staan).
 * kWh: genoemd, of uit de genoemde SCOP (m³ × 9,769 × ketelrendement ÷ SCOP). Geeft { gasEuro, kwh, stroomEuro } (null = onbekend).
 */
export function offerteEuros(o, rendement) {
  const kwh = o.kwhClaim ?? (o.scopClaim !== null && o.m3Claim !== null ? (o.m3Claim * KWH_PER_M3 * rendement / 100) / o.scopClaim : null);
  return {
    gasEuro: o.m3Claim !== null && o.gasprijsClaim !== null ? o.m3Claim * o.gasprijsClaim : null,
    kwh,
    stroomEuro: kwh !== null && o.stroomprijsClaim !== null ? kwh * o.stroomprijsClaim : null,
  };
}
export const offerteIngevuld = (o) => o.m3Claim !== null || o.euroClaim !== null || o.prijs !== null;

/**
 * Bovengrens van het deel van de stookwarmte dat een warmtepomp met dit vermogen kan leveren, per dag gerekend:
 * per dag warmtevraag = stookgas × 9,769 kWh × ketelrendement; de warmtepomp levert hooguit vermogen × 24 uur.
 * Geeft { dekking (0..1), dagenTeKrap, piekKw (gemiddelde warmtevraag op de koudste dag) } of null.
 */
export function maxDekking(gas, periode, basisM3, rendement, kw) {
  if (!kw) return null;
  const dagen = gas.filter((d) => d.datum >= periode.van && d.datum <= periode.tot && d.m3);
  let vraag = 0; let geleverd = 0; let teKrap = 0; let piek = 0;
  for (const d of dagen) {
    const w = Math.max(0, d.m3 - basisM3) * KWH_PER_M3 * rendement / 100;
    vraag += w; geleverd += Math.min(w, kw * 24);
    if (w > kw * 24) teKrap++;
    piek = Math.max(piek, w / 24);
  }
  return vraag > 0 ? { dekking: geleverd / vraag, dagenTeKrap: teKrap, piekKw: piek } : null;
}

/**
 * Zet een offerte naast de simulatie met je eigen verbruik en prijzen.
 *  o: schoneOfferte(); inst: huidige simulatie-instellingen; reken(sim) = simuleer(...) voor de gekozen periode;
 *  resNu: reken(inst); dekking: maxDekking() of null.
 * Geeft twee scenario's en een lijst controles { soort: 'goed' | 'let' | 'fout', tekst }:
 *  - offerte: de geclaimde m³ (en het geclaimde stroomverbruik of de SCOP) doorgerekend met jouw prijzen;
 *  - eigen: de besparing% en SCOP van de simulatie, met prijs, subsidie en onderhoud uit de offerte.
 */
export function toetsOfferte(o, inst, reken, resNu, dekking) {
  const prijsVelden = {
    investering: o.prijs ?? inst.investering, subsidie: o.subsidie ?? (o.prijs !== null ? 0 : inst.subsidie), onderhoud: o.onderhoud ?? 0,
  };
  const stook = resNu.stookM3;
  const totaal = resNu.jaar.m3Nu;
  const claimPct = o.m3Claim !== null && stook > 0 ? (100 * o.m3Claim) / stook : null;
  const stroom = o.kwhClaim !== null ? { stroomVia: 'kwh', kwhJaar: o.kwhClaim } : o.scopClaim !== null ? { stroomVia: 'scop', scop: o.scopClaim } : {};
  const offerte = claimPct === null ? null
    : reken(schoneSimulatie({ ...inst, ...stroom, ...prijsVelden, besparing: Math.min(100, claimPct) }));
  const eigenInst = schoneSimulatie({ ...inst, ...prijsVelden });
  const eigen = reken(eigenInst);
  const c = [];
  const n0 = (v) => Math.round(v).toLocaleString('nl-NL');
  const n1 = (v) => v.toLocaleString('nl-NL', { maximumFractionDigits: 1, minimumFractionDigits: 1 });
  const eu = (v) => `€\u00a0${n0(v)}`;

  if (o.gasNu !== null && totaal > 0) {
    const afw = (100 * (o.gasNu - totaal)) / totaal;
    c.push(Math.abs(afw) <= 10
      ? { soort: 'goed', tekst: `De offerte gaat uit van ${n0(o.gasNu)} m³ gas per jaar; jij verbruikte ${n0(totaal)} m³ in de gekozen periode. Dat klopt goed.` }
      : { soort: 'let', tekst: `De offerte gaat uit van ${n0(o.gasNu)} m³ gas per jaar, jij verbruikte ${n0(totaal)} m³ (${afw > 0 ? '+' : '−'}${n0(Math.abs(afw))}%). Alle bedragen in de offerte schuiven daardoor mee.` });
  }
  if (claimPct !== null) {
    const vanTotaal = totaal > 0 ? ` (${n0((100 * o.m3Claim) / totaal)}% van al je gas)` : '';
    const basis = ` Van je ${n0(totaal)} m³ gaat ongeveer ${n0(totaal - stook)} m³ naar warm water en koken; dat blijft de ketel leveren.`;
    if (claimPct > 100) c.push({ soort: 'fout', tekst: `De offerte claimt ${n0(o.m3Claim)} m³ minder gas${vanTotaal}. Dat is meer dan al je gas voor verwarming (${n0(stook)} m³ per jaar).${basis}` });
    else if (claimPct > 85) c.push({ soort: 'let', tekst: `De offerte claimt ${n0(o.m3Claim)} m³ minder gas${vanTotaal}: ${n0(claimPct)}% van je gas voor verwarming. Gangbaar voor een hybride warmtepomp is 60 tot 80%; in een ouder huis met hoge aanvoertemperatuur eerder minder.${basis}` });
    else c.push({ soort: 'goed', tekst: `De offerte claimt ${n0(o.m3Claim)} m³ minder gas${vanTotaal}: ${n0(claimPct)}% van je gas voor verwarming. Dat ligt binnen wat gangbaar is (60 tot 80%).` });
  }
  if (dekking && o.vermogen !== null) {
    const max = 100 * dekking.dekking;
    const tekst = `Op je koudste dag vroeg je huis gemiddeld ${n1(dekking.piekKw)} kW warmte. Een warmtepomp van ${n1(o.vermogen)} kW kan per dag gerekend hooguit ${n0(max)}% van je verwarming leveren`
      + (dekking.dagenTeKrap ? ` (op ${dekking.dagenTeKrap} dagen is hij te klein en springt de ketel bij)` : '') + '. In de praktijk is dat lager: bij vorst levert hij minder en \'s ochtends vraagt het opwarmen meer.';
    c.push({ soort: claimPct !== null && claimPct > max ? 'fout' : 'goed', tekst: claimPct !== null && claimPct > max ? `${tekst} De geclaimde ${n0(claimPct)}% past daar niet in.` : tekst });
  }
  if (offerte) {
    const kwhOff = offerte.jaar.extraKwh;
    if (o.kwhClaim === null && o.scopClaim === null) {
      c.push({ soort: 'let', tekst: `De offerte noemt geen stroomverbruik. Bij SCOP ${n1(resNu.scopEffectief ?? effectieveScop(inst))}${inst.stroomVia === 'aanvoer' ? (inst.aanvoerSoort === 'weer' ? ' (weersafhankelijke aanvoer)' : ` (aanvoer ${n0(inst.aanvoer)} °C)`) : ''} kost ${n0(Math.min(o.m3Claim, stook))} m³ minder gas ongeveer ${n0(kwhOff)} kWh stroom per jaar (${eu(offerte.jaar.extraStroom)}).` });
    } else {
      const scop = (Math.min(o.m3Claim, stook) * KWH_PER_M3 * inst.rendement / 100) / Math.max(1, kwhOff);
      // fix-24: vergelijk met de SCOP die bij jouw aanvoertemperatuur te verwachten is
      const verwacht = inst.stroomVia === 'aanvoer' && resNu.scopEffectief ? resNu.scopEffectief : scopUitAanvoer(inst); // fix-25: per dag
      const hoog = scop > verwacht + 0.5;
      c.push({ soort: hoog ? 'let' : 'goed', tekst: `Volgens de offerte gebruikt de warmtepomp ${n0(kwhOff)} kWh per jaar; dat is een SCOP van ${n1(scop)}.`
        + ` Bij jouw ${inst.aanvoerSoort === 'weer' && inst.stroomVia === 'aanvoer' ? 'weersafhankelijke aanvoer' : `aanvoertemperatuur van ${n0(inst.aanvoer)} °C`} is ongeveer ${n1(verwacht)} te verwachten`
        + (hoog ? '; de offerte is dus optimistisch.' : scop < verwacht - 0.5 ? '; de offerte rekent voorzichtig.' : ', dus dat klopt.') });
    }
    if (o.euroClaim !== null) {
      const gasEuro = offerte.jaar.gasNu - offerte.jaar.gasNieuw;
      const netto = offerte.jaarBesparing;
      // fix-26: met een gasprijs uit de offerte is te zien wat de offerte voor stroom rekent (zie verderop); dan geen gok
      if (o.gasprijsClaim === null && o.euroClaim > netto * 1.15 && Math.abs(o.euroClaim - gasEuro) < Math.abs(o.euroClaim - netto)) {
        c.push({ soort: 'fout', tekst: `De offerte belooft ${eu(o.euroClaim)} per jaar. Met jouw prijzen is ${n0(Math.min(o.m3Claim, stook))} m³ gas ${eu(gasEuro)} waard, maar de extra stroom kost ${eu(offerte.jaar.extraStroom)}. Netto blijft ${eu(netto)} over: de offerte lijkt de extra stroom niet mee te tellen.` });
      } else if (Math.abs(o.euroClaim - netto) <= Math.max(50, netto * 0.15)) {
        c.push({ soort: 'goed', tekst: `De offerte belooft ${eu(o.euroClaim)} per jaar; met jouw prijzen en de extra stroom kom je op ${eu(netto)}. Dat klopt redelijk.` });
      } else {
        c.push({ soort: 'let', tekst: `De offerte belooft ${eu(o.euroClaim)} per jaar; met jouw prijzen (gas ${eu(gasEuro)} minder, stroom ${eu(offerte.jaar.extraStroom)} meer) kom je op ${eu(netto)}.` });
      }
    }
  }
  // fix-26: prijzen in de offerte tegen jouw prijzen
  if (offerte) {
    const bespaardM3 = offerte.jaar.m3Nu - offerte.jaar.m3Nieuw;
    const jouwGas = bespaardM3 > 0 ? (offerte.jaar.gasNu - offerte.jaar.gasNieuw) / bespaardM3 : null;
    const jouwStroom = offerte.jaar.extraKwh > 0 ? offerte.jaar.extraStroom / offerte.jaar.extraKwh : null;
    const p2 = (v) => `€\u00a0${v.toLocaleString('nl-NL', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    if (o.gasprijsClaim !== null && jouwGas) {
      const hoog = o.gasprijsClaim > jouwGas * 1.1;
      c.push({ soort: hoog ? 'let' : 'goed', tekst: `De offerte rekent met ${p2(o.gasprijsClaim)} per m³ gas. Elke m³ die jij minder verbruikt, scheelt jou ${p2(jouwGas)} (leveringsprijs, energiebelasting en btw; de vaste kosten blijven).`
        + (hoog ? ' De offerte rekent dus met een hogere gasprijs dan jij betaalt, en de besparing valt hoger uit.' : '') });
    }
    if (o.stroomprijsClaim !== null && jouwStroom) {
      const laag = o.stroomprijsClaim < jouwStroom * 0.9;
      c.push({ soort: laag ? 'let' : 'goed', tekst: `De offerte rekent met ${p2(o.stroomprijsClaim)} per kWh stroom; jij betaalt ${p2(jouwStroom)}.`
        + (laag ? ' Met een te lage stroomprijs lijkt de warmtepomp goedkoper dan hij is.' : '') });
    }
    const e = offerteEuros(o, inst.rendement);
    if (e.gasEuro !== null && o.euroClaim !== null && e.stroomEuro === null) {
      const rest = e.gasEuro - o.euroClaim;
      c.push({ soort: rest > 0 ? 'goed' : 'fout', tekst: rest > 0
        ? `${n0(o.m3Claim)} m³ × ${p2(o.gasprijsClaim)} is ${eu(e.gasEuro)} minder gaskosten. De offerte belooft ${eu(o.euroClaim)}, dus rekent de offerte ${eu(rest)} voor stroom${o.onderhoud ? ' (en misschien onderhoud)' : ''}`
          + (e.kwh ? `: ${p2(rest / e.kwh)} per kWh bij ${n0(e.kwh)} kWh.` : '.')
        : `${n0(o.m3Claim)} m³ × ${p2(o.gasprijsClaim)} is ${eu(e.gasEuro)}, maar de offerte belooft ${eu(o.euroClaim)}: meer dan het gas waard is. De extra stroom is dan niet meegeteld.` });
    }
  }
  if (o.onderhoud) c.push({ soort: 'let', tekst: `Onderhoud kost ${eu(o.onderhoud)} per jaar. Dat gaat van de besparing af; reken na of de offerte dat meetelt. Hier is het overal meegeteld.` });
  if (o.tvtClaim !== null && o.euroClaim) {
    const bruto = (o.prijs ?? 0) / o.euroClaim;
    const nettoTvt = Math.max(0, (o.prijs ?? 0) - (o.subsidie ?? 0)) / o.euroClaim;
    const echt = offerte ? offerte.terugverdientijd : eigen.terugverdientijd;
    const slot = echt === null ? ' Met jouw prijzen, de extra stroom en het onderhoud verdien je hem niet terug.' : ` Met jouw prijzen, de extra stroom en het onderhoud wordt het ${echt > 50 ? 'meer dan 50' : n1(echt)} jaar.`;
    if (o.prijs !== null && Math.abs(o.tvtClaim - bruto) < 0.3 && Math.abs(bruto - nettoTvt) >= 0.3) c.push({ soort: 'let', tekst: `De terugverdientijd van ${n1(o.tvtClaim)} jaar is de prijs vóór subsidie gedeeld door de geclaimde besparing. Na subsidie zou het ${n1(nettoTvt)} jaar zijn, maar alleen als die besparing klopt.${slot}` });
    else if (o.prijs !== null && Math.abs(o.tvtClaim - nettoTvt) < 0.3) c.push({ soort: 'goed', tekst: `De terugverdientijd van ${n1(o.tvtClaim)} jaar is de investering na subsidie gedeeld door de geclaimde besparing.${slot}` });
    else c.push({ soort: 'let', tekst: `De offerte noemt een terugverdientijd van ${n1(o.tvtClaim)} jaar.${slot}` });
  }
  return { claimPct, offerte, eigen, eigenInst, checks: c };
}
