// fix-14: kostenopbouw per maand voor het tabblad Kosten (zie docs/rekenregels.md, "Kosten per maand").
// Alle onderdelen worden excl. btw berekend; de btw is een apart onderdeel. Bedragen per dag, opgeteld per maand.
import { cbsTarief, ebTarief } from './gasprijs.js';
import { splitsRegel, getal } from './data.js';

/** btw op energie: 9% van 1 juli t/m 31 december 2022, anders 21%. */
export function btwVoet(datum) {
  return datum >= '2022-07-01' && datum <= '2022-12-31' ? 0.09 : 0.21;
}

/** Onderdelen in vaste volgorde (de kleur hoort bij het onderdeel, niet bij de positie). */
export const ONDERDELEN = [
  { veld: 'verbruik', label: 'Verbruik (marktprijs / leveringstarief)', kort: 'Verbruik', kleur: '--serie-1' },
  { veld: 'opslag', label: 'Opslag leverancier', kort: 'Opslag', kleur: '--serie-2' },
  { veld: 'eb', label: 'Energiebelasting', kort: 'Energiebelasting', kleur: '--serie-3' },
  { veld: 'vast', label: 'Vaste kosten (vastrecht en netbeheer)', kort: 'Vaste kosten', kleur: '--serie-4' },
  { veld: 'btw', label: 'Btw', kort: 'Btw', kleur: '--serie-5' },
  { veld: 'vermindering', label: 'Vermindering energiebelasting', kort: 'Vermindering', kleur: '--serie-6' },
];

export const STANDAARD_KOSTEN = {
  gasVastrecht: 0, gasNetbeheer: 0, stroomVastrecht: 0, stroomNetbeheer: 0,
  stroomTarief: 0.30, stroomVastTarief: 0.30, vermindering: true,
};

/** Controleert de kosteninstellingen van een adres (bedragen incl. btw). */
export function schoneKosten(k) {
  const uit = { ...STANDAARD_KOSTEN };
  if (!k || typeof k !== 'object') return uit;
  const bedrag = (v, max) => { const n = Number(v); return Number.isFinite(n) && n >= 0 && n <= max ? Math.round(n * 10000) / 10000 : null; };
  for (const [veld, max] of [['gasVastrecht', 500], ['gasNetbeheer', 500], ['stroomVastrecht', 500], ['stroomNetbeheer', 500], ['stroomTarief', 5], ['stroomVastTarief', 5]]) {
    const n = bedrag(k[veld], max); if (n !== null) uit[veld] = n;
  }
  if (typeof k.vermindering === 'boolean') uit.vermindering = k.vermindering;
  return uit;
}

/** Leest energiebelasting stroom en de vermindering per jaar. */
export async function laadStroomTarieven() {
  const r = await fetch('data/publiek/energiebelasting_stroom.csv', { cache: 'no-cache' });
  if (!r.ok) throw new Error(`energiebelasting_stroom.csv: HTTP ${r.status}`);
  const regels = (await r.text()).split(/\r?\n/).filter((x) => x.trim() && !x.trimStart().startsWith('#'));
  const kop = splitsRegel(regels[0], ',');
  const eb = new Map(); const vermindering = new Map();
  for (const regel of regels.slice(1)) {
    const v = Object.fromEntries(kop.map((k, i) => [k, splitsRegel(regel, ',')[i]]));
    const jaar = Number(v.jaar);
    if (!Number.isInteger(jaar)) continue;
    const t = getal(v.eb_kwh_incl_btw); if (t !== null) eb.set(jaar, t);
    const vm = getal(v.vermindering_incl_btw); if (vm !== null) vermindering.set(jaar, vm);
  }
  return { eb, vermindering, laatste: Math.max(...eb.keys()) };
}

const dagenInMaand = (maand) => { const [j, m] = maand.split('-').map(Number); return new Date(Date.UTC(j, m, 0)).getUTCDate(); };
const dagenInJaar = (j) => ((j % 4 === 0 && j % 100 !== 0) || j % 400 === 0 ? 366 : 365);

/**
 * Kosten per maand. invoer:
 *  gas: gasrijen (weergave: datum, jaar, m3, euro), stroom: kale stroomrijen (kwh_*, terug_*)
 *  t: { gas: tarieven uit gasprijs.js, stroom: laadStroomTarieven() }
 *  inst: { opslag (gas, incl. btw), vastGas: 'cbs' | getal (incl. btw), kosten: schoneKosten() }
 *  welke: 'samen' | 'gas' | 'stroom'
 * Geeft per maand {maand, dagen, onderdelen..., totaal, vastTotaal, m3, kwh, gasZonderKosten} terug.
 */
export function kostenPerMaand({ gas, stroom }, t, inst, welke = 'samen') {
  const k = inst.kosten;
  const maanden = new Map();
  const maand = (m) => {
    if (!maanden.has(m)) {
      maanden.set(m, { maand: m, verbruik: 0, opslag: 0, eb: 0, vast: 0, btw: 0, vermindering: 0, vastTotaal: 0, m3: 0, kwh: 0, dagenGas: 0, dagenStroom: 0, gasZonderKosten: 0, dagen: new Set() });
    }
    return maanden.get(m);
  };
  // Per dag: onderdelen excl. btw, btw apart; "vast" = zelfde dag bij een vast leveringstarief.
  const telDag = (m, datum, delen, vastDelen) => {
    const voet = btwVoet(datum);
    let som = 0; let vastSom = 0;
    for (const [veld, v] of Object.entries(delen)) { m[veld] += v; som += v; }
    for (const v of Object.values(vastDelen)) vastSom += v;
    m.btw += som * voet;
    m.vastTotaal += vastSom * (1 + voet);
  };

  if (welke !== 'stroom') {
    for (const d of gas) {
      const m = maand(d.datum.slice(0, 7));
      const voet = btwVoet(d.datum);
      const ebExcl = ebTarief(t.gas, d.jaar) / (1 + voet);
      const vastDag = (k.gasVastrecht + k.gasNetbeheer) / (1 + voet) / dagenInMaand(m.maand);
      const m3 = d.m3 || 0;
      let verbruik;
      if (d.euro !== null && d.euro !== undefined) verbruik = d.euro / (1 + voet);
      else { verbruik = 0; if (m3 > 0) m.gasZonderKosten += m3; }
      const opslag = (d.euro !== null && d.euro !== undefined ? m3 : 0) * inst.opslag / (1 + voet);
      const vastLevering = (inst.vastGas === 'cbs' ? cbsTarief(t.gas, d.datum.slice(0, 7)) : inst.vastGas) / (1 + voet);
      // Dagen zonder marktprijs (bv. uit meterstanden) tellen aan beide kanten zonder leveringskosten, zodat de vergelijking eerlijk blijft.
      const metPrijs = d.euro !== null && d.euro !== undefined;
      telDag(m, d.datum, { verbruik, opslag, eb: m3 * ebExcl, vast: vastDag }, { levering: metPrijs ? m3 * vastLevering : 0, eb: m3 * ebExcl, vast: vastDag });
      m.m3 += m3; m.dagenGas++; m.dagen.add(d.datum);
    }
  }
  if (welke !== 'gas') {
    for (const d of stroom) {
      const m = maand(d.datum.slice(0, 7));
      const jaar = Number(d.datum.slice(0, 4));
      const voet = btwVoet(d.datum);
      // Saldering (tot 2027): teruglevering wordt verrekend met verbruik; hier per dag benaderd.
      const netto = (d.kwh_normaal || 0) + (d.kwh_dal || 0) - (d.terug_normaal || 0) - (d.terug_dal || 0);
      const ebIncl = t.stroom.eb.get(jaar) ?? t.stroom.eb.get(t.stroom.laatste);
      const ebExcl = ebIncl / (1 + voet);
      const vastDag = (k.stroomVastrecht + k.stroomNetbeheer) / (1 + voet) / dagenInMaand(m.maand);
      const vmIncl = k.vermindering ? (t.stroom.vermindering.get(jaar) ?? 0) : 0;
      const vm = -(vmIncl / (1 + voet)) / dagenInJaar(jaar);
      telDag(m, d.datum,
        { verbruik: netto * k.stroomTarief / (1 + voet), eb: netto * ebExcl, vast: vastDag, vermindering: vm },
        { levering: netto * k.stroomVastTarief / (1 + voet), eb: netto * ebExcl, vast: vastDag, vermindering: vm });
      m.kwh += netto; m.dagenStroom++; m.dagen.add(d.datum);
    }
  }
  return [...maanden.values()].sort((a, b) => a.maand.localeCompare(b.maand)).map((m) => {
    const totaal = m.verbruik + m.opslag + m.eb + m.vast + m.vermindering + m.btw;
    return { ...m, dagen: m.dagen.size, volledig: m.dagen.size >= dagenInMaand(m.maand) - 1, totaal, sleutel: m.maand, verschil: m.vastTotaal - totaal };
  });
}
