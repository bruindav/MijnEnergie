// fix-41: stroomVergelijk (invoer voor de vergelijking met een dynamisch contract) hoort bij de kosteninstellingen van een adres.
// fix-17: stroomprijs per extra kWh voor het tabblad Simulatie (stroomPrijsPerKwh).
// fix-15: kosten per contractperiode, netbeheer en leverancierstabel.
// fix-14 (contracten en netbeheer: fix-15): kostenopbouw per maand voor het tabblad Kosten (zie docs/rekenregels.md, "Kosten per maand").
// Alle onderdelen worden excl. btw berekend; de btw is een apart onderdeel. Bedragen per dag, opgeteld per maand.
import { cbsTarief, ebTarief } from './gasprijs.js';
import { splitsRegel, getal } from './data.js';
import { schoneKeuze } from './contractkeuze.js'; // fix-41

/** btw op energie: 9% van 1 juli t/m 31 december 2022, anders 21%. */
export function btwVoet(datum) {
  return datum >= '2022-07-01' && datum <= '2022-12-31' ? 0.09 : 0.21;
}

/** Onderdelen in vaste volgorde (de kleur hoort bij het onderdeel, niet bij de positie). fix-15: vaste kosten gesplitst. */
export const ONDERDELEN = [
  { veld: 'verbruik', label: 'Verbruik (marktprijs / leveringstarief)', kort: 'Verbruik', kleur: '--serie-1', nr: 1 },
  { veld: 'opslag', label: 'Opslag leverancier', kort: 'Opslag', kleur: '--serie-2', nr: 2 },
  { veld: 'eb', label: 'Energiebelasting', kort: 'Energiebelasting', kleur: '--serie-3', nr: 3 },
  { veld: 'vastrecht', label: 'Vaste leveringskosten', kort: 'Vaste leveringskosten', kleur: '--serie-4', nr: 4 },
  { veld: 'netbeheer', label: 'Netbeheerkosten', kort: 'Netbeheer', kleur: '--serie-7', nr: 7 },
  { veld: 'btw', label: 'Btw', kort: 'Btw', kleur: '--serie-5', nr: 5 },
  { veld: 'vermindering', label: 'Vermindering energiebelasting', kort: 'Vermindering', kleur: '--serie-6', nr: 6 },
];

// fix-15: netbeheerders met een tarieventabel (app/data/publiek/netbeheer.csv).
export const NETBEHEERDERS = [
  ['enexis', 'Enexis'], ['liander', 'Liander'], ['stedin', 'Stedin'], ['coteq', 'Coteq'], ['rendo', 'Rendo'], ['westland', 'Westland Infra'],
];

export const STANDAARD_KOSTEN = {
  gasVastrecht: 0, gasNetbeheer: 0, stroomVastrecht: 0, stroomNetbeheer: 0,
  stroomTarief: 0.30, stroomVastTarief: 0.30, vermindering: true,
};

const bedrag = (v, max) => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v); return Number.isFinite(n) && n >= 0 && n <= max ? Math.round(n * 100000) / 100000 : null;
};
const DATUM = /^\d{4}-\d{2}-\d{2}$/;
export const MAX_CONTRACTEN = 30;

export const PERIODES = ['dag', 'maand', 'jaar'];

/** fix-15: controleert één contractperiode. Bedragen staan zoals op het contract: excl. of incl. btw, vaste kosten per dag, maand of jaar. */
export function schoonContract(c) {
  if (!c || typeof c !== 'object') return null;
  const id = typeof c.id === 'string' && /^[a-z0-9]{1,16}$/.test(c.id) ? c.id : null;
  if (!id) return null;
  const van = typeof c.van === 'string' && DATUM.test(c.van) ? c.van : '';
  const tot = typeof c.tot === 'string' && DATUM.test(c.tot) ? c.tot : '';
  if (van && tot && tot < van) return null;
  return {
    id,
    leverancier: String(c.leverancier ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 40),
    soort: c.soort === 'vast' ? 'vast' : 'dynamisch',
    van, tot,
    exclBtw: c.exclBtw === true,
    vastPer: PERIODES.includes(c.vastPer) ? c.vastPer : 'maand',
    gasTarief: bedrag(c.gasTarief, 5) ?? 0,
    gasOpslag: bedrag(c.gasOpslag, 5) ?? 0,
    stroomTarief: bedrag(c.stroomTarief, 5) ?? 0,
    inclEb: c.inclEb === true,
    gasVastrecht: bedrag(c.gasVastrecht, 2000) ?? 0,
    stroomVastrecht: bedrag(c.stroomVastrecht, 2000) ?? 0,
    // netbeheer volgens het contract; null = uit de netbeheertabel of het eigen bedrag per jaar
    gasNetbeheer: bedrag(c.gasNetbeheer, 2000),
    stroomNetbeheer: bedrag(c.stroomNetbeheer, 2000),
  };
}

/** Vast bedrag (zoals op het contract) omgerekend naar één dag. */
export function perDag(v, per, maand) {
  if (per === 'dag') return v;
  if (per === 'jaar') return v / dagenInJaar(Number(maand.slice(0, 4)));
  return v / dagenInMaand(maand);
}

/** fix-15: netbeheerders per drager en eigen bedragen per jaar (per maand, incl. btw). */
export function schoonNetbeheer(n) {
  const sleutels = new Set(NETBEHEERDERS.map(([k]) => k));
  const uit = { stroom: '', gas: '', eigen: {} };
  if (!n || typeof n !== 'object') return uit;
  if (sleutels.has(n.stroom)) uit.stroom = n.stroom;
  if (sleutels.has(n.gas)) uit.gas = n.gas;
  if (n.eigen && typeof n.eigen === 'object') {
    for (const [jaar, w] of Object.entries(n.eigen).slice(0, 30)) {
      if (!/^20\d{2}$/.test(jaar) || !w || typeof w !== 'object') continue;
      const stroom = bedrag(w.stroom, 200); const gas = bedrag(w.gas, 200);
      if (stroom !== null || gas !== null) uit.eigen[jaar] = { stroom, gas };
    }
  }
  return uit;
}

/** Controleert de kosteninstellingen van een adres (bedragen incl. btw). fix-15: met contracten en netbeheer. */
export function schoneKosten(k) {
  const uit = { ...STANDAARD_KOSTEN };
  if (!k || typeof k !== 'object') return uit;
  for (const [veld, max] of [['gasVastrecht', 500], ['gasNetbeheer', 500], ['stroomVastrecht', 500], ['stroomNetbeheer', 500], ['stroomTarief', 5], ['stroomVastTarief', 5]]) {
    const n = bedrag(k[veld], max); if (n !== null) uit[veld] = n;
  }
  if (typeof k.vermindering === 'boolean') uit.vermindering = k.vermindering;
  if (Array.isArray(k.contracten)) {
    uit.contracten = sorteerContracten(k.contracten.slice(0, MAX_CONTRACTEN).map(schoonContract).filter(Boolean));
  }
  if (k.netbeheer) uit.netbeheer = schoonNetbeheer(k.netbeheer);
  if (k.stroomVergelijk) uit.stroomVergelijk = schoneKeuze(k.stroomVergelijk); // fix-41
  return uit;
}

export const sorteerContracten = (lijst) => [...lijst].sort((a, b) => (a.van || '0000').localeCompare(b.van || '0000'));

/**
 * fix-15: contracten van een adres. Zonder contracten (instellingen van fix-14) wordt één dynamisch contract
 * zonder begin- en einddatum gemaakt uit de oude velden, met de opslag van het tabblad Gasprijs.
 */
export function contractenVan(k, opslag) {
  if (k.contracten && k.contracten.length) return k.contracten;
  if (k.contracten) return [];
  return [{
    id: 'c1', leverancier: '', soort: 'dynamisch', van: '', tot: '', exclBtw: false, vastPer: 'maand', gasTarief: 0, gasOpslag: opslag,
    stroomTarief: k.stroomTarief, inclEb: false, gasVastrecht: k.gasVastrecht, stroomVastrecht: k.stroomVastrecht,
    gasNetbeheer: null, stroomNetbeheer: null, gemigreerd: true,
  }];
}

/** Contract dat op een datum geldt (lege van/tot = open). */
export function contractOp(contracten, datum) {
  for (const c of contracten) if ((!c.van || datum >= c.van) && (!c.tot || datum <= c.tot)) return c;
  return null;
}

/** Overlappen twee periodes? Geeft het eerste paar terug, of null. */
export function overlap(contracten) {
  const l = sorteerContracten(contracten);
  for (let i = 1; i < l.length; i++) {
    const vorige = l[i - 1];
    if (!vorige.tot || !l[i].van || l[i].van <= vorige.tot) return [vorige, l[i]];
  }
  return null;
}

/** Leest de netbeheertabel: Map 'beheerder|jaar' -> { stroom, gas } (per jaar, incl. btw). */
export async function laadNetbeheer() {
  const rijen = await leesCsv('data/publiek/netbeheer.csv');
  const m = new Map();
  for (const v of rijen) {
    const jaar = Number(v.jaar);
    if (!Number.isInteger(jaar) || !v.netbeheerder) continue;
    m.set(`${v.netbeheerder}|${jaar}`, { stroom: getal(v.stroom_jaar_incl_btw), gas: getal(v.gas_jaar_incl_btw) });
  }
  return m;
}

/** Leest de leverancierstabel (voorstel vaste leveringskosten). */
export async function laadLeveranciers() {
  return (await leesCsv('data/publiek/leveranciers.csv'))
    .map((v) => ({ naam: String(v.leverancier || '').slice(0, 40), stroom: getal(v.stroom_maand), gas: getal(v.gas_maand), peildatum: v.peildatum }))
    .filter((l) => l.naam);
}

async function leesCsv(pad) {
  const r = await fetch(pad, { cache: 'no-cache' });
  if (!r.ok) throw new Error(`${pad.split('/').pop()}: HTTP ${r.status}`);
  const regels = (await r.text()).split(/\r?\n/).filter((x) => x.trim() && !x.trimStart().startsWith('#'));
  const kop = splitsRegel(regels[0], ',');
  return regels.slice(1).map((regel) => { const w = splitsRegel(regel, ','); return Object.fromEntries(kop.map((k, i) => [k, w[i]])); });
}

/**
 * Netbeheerkosten per maand (incl. btw) voor een drager en jaar.
 * Volgorde: eigen bedrag voor dat jaar, dan de tabel van de gekozen netbeheerder, dan het oude bedrag uit fix-14.
 */
export function netbeheerPerMaand(k, tabel, drager, jaar) {
  const nb = k.netbeheer || schoonNetbeheer(null);
  const eigen = nb.eigen[String(jaar)]?.[drager];
  if (eigen !== null && eigen !== undefined) return { bedrag: eigen, bron: 'eigen' };
  const rij = nb[drager] ? tabel?.get(`${nb[drager]}|${jaar}`) : null;
  if (rij && rij[drager] !== null && rij[drager] !== undefined) return { bedrag: rij[drager] / 12, bron: 'tabel' };
  const oud = drager === 'gas' ? k.gasNetbeheer : k.stroomNetbeheer;
  if (oud > 0) return { bedrag: oud, bron: 'oud' };
  return { bedrag: 0, bron: 'onbekend' };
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

function dagenInMaand(maand) { const [j, m] = maand.split('-').map(Number); return new Date(Date.UTC(j, m, 0)).getUTCDate(); }
function dagenInJaar(j) { return (j % 4 === 0 && j % 100 !== 0) || j % 400 === 0 ? 366 : 365; }

/**
 * Kosten per maand. invoer:
 *  gas: gasrijen (weergave: datum, jaar, m3, euro), stroom: kale stroomrijen (kwh_*, terug_*)
 *  t: { gas: tarieven uit gasprijs.js, stroom: laadStroomTarieven(), netbeheer: laadNetbeheer() }
 *  inst: { kosten: schoneKosten(), contracten: contractenVan(), vastGas: 'cbs' | getal (incl. btw) }
 *  welke: 'samen' | 'gas' | 'stroom'
 * fix-15: per dag geldt het contract van die dag (vast: leveringstarief; dynamisch: marktprijs + opslag),
 * met de vaste leveringskosten van dat contract en de netbeheerkosten van het jaar.
 * "Bij vast tarief" = dezelfde dag met het vaste vergelijkingstarief (gas: CBS of eigen; stroom: instelling).
 */
export function kostenPerMaand({ gas, stroom }, t, inst, welke = 'samen') {
  const k = inst.kosten;
  const contracten = inst.contracten;
  const maanden = new Map();
  const maand = (m) => {
    if (!maanden.has(m)) {
      maanden.set(m, {
        maand: m, verbruik: 0, opslag: 0, eb: 0, vastrecht: 0, netbeheer: 0, btw: 0, vermindering: 0, vastTotaal: 0,
        m3: 0, kwh: 0, gasZonderKosten: 0, dagenZonderContract: 0, netbeheerOnbekend: new Set(), contracten: new Set(), dagen: new Set(),
      });
    }
    return maanden.get(m);
  };
  const telDag = (m, datum, delen, vastDelen) => {
    const voet = btwVoet(datum);
    let som = 0; let vastSom = 0;
    for (const [veld, v] of Object.entries(delen)) { m[veld] += v; som += v; }
    for (const v of Object.values(vastDelen)) vastSom += v;
    m.btw += som * voet;
    m.vastTotaal += vastSom * (1 + voet);
  };
  const ebGas = (jaar) => ebTarief(t.gas, jaar);
  const ebStroom = (jaar) => t.stroom.eb.get(jaar) ?? t.stroom.eb.get(t.stroom.laatste);
  const beginjaar = (c, jaar) => (c.van ? Number(c.van.slice(0, 4)) : jaar);
  // Contractbedrag naar excl. btw (het contract kan excl. of incl. btw zijn).
  const excl = (c, v, voet) => (c.exclBtw ? v : v / (1 + voet));
  // Prijs per eenheid excl. btw en zonder energiebelasting; "incl. EB" haalt de energiebelasting van het beginjaar eraf.
  const zonderEb = (c, v, eb, jaar, voet) => Math.max(0, excl(c, v, voet) - (c.inclEb ? eb(beginjaar(c, jaar)) / (1 + voet) : 0));
  // Netbeheer per dag excl. btw: uit het contract, anders eigen bedrag per jaar of de tabel.
  const netbeheerDag = (m, c, drager, jaar, voet) => {
    const uitContract = c ? c[`${drager}Netbeheer`] : null;
    if (uitContract !== null && uitContract !== undefined) return excl(c, perDag(uitContract, c.vastPer, m.maand), voet);
    const nb = netbeheerPerMaand(k, t.netbeheer, drager, jaar);
    if (nb.bron === 'onbekend') m.netbeheerOnbekend.add(`${drager} ${jaar}`);
    return nb.bedrag / (1 + voet) / dagenInMaand(m.maand);
  };
  const vastrechtDag = (m, c, drager, voet) => (c ? excl(c, perDag(c[`${drager}Vastrecht`], c.vastPer, m.maand), voet) : 0);

  if (welke !== 'stroom') {
    for (const d of gas) {
      const m = maand(d.datum.slice(0, 7));
      const voet = btwVoet(d.datum);
      const jaar = Number(d.datum.slice(0, 4));
      const c = contractOp(contracten, d.datum);
      const ebExcl = ebGas(jaar) / (1 + voet);
      const netbeheer = netbeheerDag(m, c, 'gas', jaar, voet);
      const vastrecht = vastrechtDag(m, c, 'gas', voet);
      const m3 = d.m3 || 0;
      const metPrijs = d.euro !== null && d.euro !== undefined;
      let verbruik = 0; let opslag = 0; let geleverd = false;
      if (!c) m.dagenZonderContract++;
      else if (c.soort === 'vast') { verbruik = m3 * zonderEb(c, c.gasTarief, ebGas, jaar, voet); geleverd = true; }
      else if (metPrijs) { verbruik = d.euro / (1 + voet); opslag = m3 * zonderEb(c, c.gasOpslag, ebGas, jaar, voet); geleverd = true; }
      else if (m3 > 0) m.gasZonderKosten += m3;
      if (c) m.contracten.add(c.id);
      const vastLevering = (inst.vastGas === 'cbs' ? cbsTarief(t.gas, d.datum.slice(0, 7)) : inst.vastGas) / (1 + voet);
      // Zonder leveringskosten aan de ene kant ook niet aan de andere kant, zodat de vergelijking eerlijk blijft.
      telDag(m, d.datum, { verbruik, opslag, eb: m3 * ebExcl, vastrecht, netbeheer },
        { levering: geleverd ? m3 * vastLevering : 0, eb: m3 * ebExcl, vastrecht, netbeheer });
      m.m3 += m3; m.dagen.add(d.datum);
    }
  }
  if (welke !== 'gas') {
    for (const d of stroom) {
      const m = maand(d.datum.slice(0, 7));
      const jaar = Number(d.datum.slice(0, 4));
      const voet = btwVoet(d.datum);
      const c = contractOp(contracten, d.datum);
      // Saldering (tot 2027): teruglevering wordt verrekend met verbruik; hier per dag benaderd.
      const netto = (d.kwh_normaal || 0) + (d.kwh_dal || 0) - (d.terug_normaal || 0) - (d.terug_dal || 0);
      const ebExcl = ebStroom(jaar) / (1 + voet);
      const netbeheer = netbeheerDag(m, c, 'stroom', jaar, voet);
      const vastrecht = vastrechtDag(m, c, 'stroom', voet);
      const vmIncl = k.vermindering ? (t.stroom.vermindering.get(jaar) ?? 0) : 0;
      const vm = -(vmIncl / (1 + voet)) / dagenInJaar(jaar);
      if (!c) m.dagenZonderContract++; else m.contracten.add(c.id);
      const verbruik = c ? netto * zonderEb(c, c.stroomTarief, ebStroom, jaar, voet) : 0;
      telDag(m, d.datum,
        { verbruik, eb: netto * ebExcl, vastrecht, netbeheer, vermindering: vm },
        { levering: c ? netto * k.stroomVastTarief / (1 + voet) : 0, eb: netto * ebExcl, vastrecht, netbeheer, vermindering: vm });
      m.kwh += netto; m.dagen.add(d.datum);
    }
  }
  return [...maanden.values()].sort((a, b) => a.maand.localeCompare(b.maand)).map((m) => {
    const totaal = m.verbruik + m.opslag + m.eb + m.vastrecht + m.netbeheer + m.vermindering + m.btw;
    return {
      ...m, dagen: m.dagen.size, volledig: m.dagen.size >= dagenInMaand(m.maand) - 1, totaal, sleutel: m.maand,
      verschil: m.vastTotaal - totaal, netbeheerOnbekend: [...m.netbeheerOnbekend], contracten: [...m.contracten],
    };
  });
}

/**
 * fix-17: prijs van één extra kWh stroom op een datum, incl. energiebelasting en btw (voor het tabblad Simulatie).
 * Zelfde regels als kostenPerMaand: leveringstarief uit het contract van die dag (zonder energiebelasting),
 * plus energiebelasting van dat jaar, plus btw. Zonder contract: het vaste vergelijkingstarief van het adres.
 * Vaste kosten veranderen niet door extra verbruik en tellen hier dus niet mee.
 */
export function stroomPrijsPerKwh(t, inst, datum) {
  const jaar = Number(datum.slice(0, 4));
  const voet = btwVoet(datum);
  const ebIncl = (j) => t.stroom.eb.get(j) ?? t.stroom.eb.get(t.stroom.laatste);
  const c = contractOp(inst.contracten, datum);
  let levering;
  if (c) {
    const begin = c.van ? Number(c.van.slice(0, 4)) : jaar;
    const excl = c.exclBtw ? c.stroomTarief : c.stroomTarief / (1 + voet);
    levering = Math.max(0, excl - (c.inclEb ? ebIncl(begin) / (1 + voet) : 0));
  } else {
    levering = inst.kosten.stroomVastTarief / (1 + voet);
  }
  return { prijs: (levering + ebIncl(jaar) / (1 + voet)) * (1 + voet), metContract: Boolean(c) };
}
