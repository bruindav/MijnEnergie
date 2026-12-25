// fix-20: P1-meter. Een dongle in de meterkast (SlimmeLezer Mini met ESPHome, zie esphome/ en docs/p1-meter.md)
// schrijft elk kwartier de meterstanden naar Firestore:
//   gebruikers/{uid}/p1/{JJJJ-MM-DD}  { sleutel, kwartieren: { q0000: {t1, t2, r1, r2, gas}, q0015: {...}, ... } }
// t1/t2 = afname tarief 1 (dal) en 2 (normaal) in kWh, r1/r2 = teruglevering in kWh, gas = gasstand in m³.
// De sleutel van een kwartier is de lokale kloktijd (Europe/Amsterdam) waarop de stand is genomen.
//
// fix-32: het lopende uur (laatste meting valt binnen een nog niet afgesloten uur) telt mee tot de laatste
//         meting, zodat je vandaag per uur kunt volgen; zo'n uur krijgt tot = minuut van die meting.
//
// Dit bestand rekent alleen: standen -> verbruik per uur en per dag. Ophalen gebeurt in firebase.js.
// Rekenregels (ook in docs/rekenregels.md):
// - Verbruik van dag D = stand om 00:00 op D+1 − stand om 00:00 op D.
// - Ontbreekt de stand van precies 00:00, dan telt de eerste stand binnen het eerste uur; die dag heet dan
//   geschat. Een dag is pas klaar als er een stand van de volgende dag is, zodat hij later niet meer verandert.
// - Zonder bruikbare begin- of eindstand (bijvoorbeeld vandaag) wordt de dag overgeslagen.
// - Daalt een stand binnen een dag, dan is de meter gewisseld: die dag wordt overgeslagen.
// - Gas dag = 07:00 tot 23:00, nacht = de rest (zoals bij de exports van de leverancier).

export const REGISTERS = ['t1', 't2', 'r1', 'r2', 'gas'];
const SLEUTEL_RE = /^q([01]\d|2[0-3])(00|15|30|45)$/;
const DAG_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_STAND = 1e7;

const rond = (v) => Math.round(v * 1000) / 1000;

function geldigeDag(s) {
  if (!DAG_RE.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export function volgendeDag(dag) {
  const d = new Date(`${dag}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

function stand(v) {
  const n = typeof v === 'number' ? v : (typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN);
  return Number.isFinite(n) && n >= 0 && n < MAX_STAND ? n : null;
}

/**
 * Controleert de documenten uit Firestore. Invoer: [{dag, kwartieren}].
 * Geeft een Map dag -> gesorteerde lijst [{min, w: {t1, t2, r1, r2, gas}}]; ongeldige onderdelen vallen weg.
 */
export function schoneMetingen(docs) {
  const per = new Map();
  for (const d of Array.isArray(docs) ? docs : []) {
    if (!d || !geldigeDag(String(d.dag)) || !d.kwartieren || typeof d.kwartieren !== 'object') continue;
    const lijst = [];
    for (const [sleutel, waarden] of Object.entries(d.kwartieren)) {
      const m = SLEUTEL_RE.exec(sleutel);
      if (!m || !waarden || typeof waarden !== 'object') continue;
      const w = {};
      for (const r of REGISTERS) w[r] = stand(waarden[r]);
      if (w.t1 === null && w.t2 === null && w.gas === null) continue;
      lijst.push({ min: Number(m[1]) * 60 + Number(m[2]), w });
    }
    if (lijst.length) per.set(String(d.dag), lijst.sort((a, b) => a.min - b.min));
  }
  return per;
}

const op = (lijst, min) => (lijst || []).find((x) => x.min === min) || null;

/** Begin- en eindstand van een dag; null als er geen bruikbare is. */
function grenzen(per, dag) {
  const vandaag = per.get(dag);
  const morgen = per.get(volgendeDag(dag));
  let begin = op(vandaag, 0);
  let eind = op(morgen, 0);
  let geschat = false;
  if (!begin) { begin = (vandaag || []).find((x) => x.min < 60) || null; geschat = true; }
  if (!eind) {
    eind = (morgen || []).find((x) => x.min < 60) || null;
    geschat = true;
  }
  return begin && eind ? { begin, eind, geschat } : null;
}

const verschil = (a, b, r) => (a.w[r] !== null && b.w[r] !== null ? b.w[r] - a.w[r] : null);

/** true als een register daalt tussen opeenvolgende metingen van begin tot eind (meterwissel). */
function daalt(per, dag, begin, eind) {
  const reeks = [
    ...(per.get(dag) || []).filter((x) => x.min >= begin.min),
    ...(per.get(volgendeDag(dag)) || []).filter((x) => x.min <= eind.min),
  ];
  for (let i = 1; i < reeks.length; i++) {
    for (const r of REGISTERS) {
      const v = verschil(reeks[i - 1], reeks[i], r);
      if (v !== null && v < -0.0005) return true;
    }
  }
  return false;
}

/**
 * Zet metingen om naar dagrijen voor stroom en gas (in het formaat van drager.js / data.js).
 * Geeft {stroom: [...], gas: [...], meldingen: [...], laatste: {dag, min} | null}.
 */
export function p1NaarDagen(per) {
  const dagen = [...per.keys()].sort();
  const stroom = [];
  const gas = [];
  const onvolledig = [];
  const wissels = [];
  for (const dag of dagen) {
    const g = grenzen(per, dag);
    if (!g) { onvolledig.push(dag); continue; }
    if (daalt(per, dag, g.begin, g.eind)) { wissels.push(dag); continue; }
    const d = Object.fromEntries(REGISTERS.map((r) => [r, verschil(g.begin, g.eind, r)]));
    if (d.t1 !== null || d.t2 !== null) {
      stroom.push({
        datum: dag,
        kwh_normaal: d.t2 === null ? null : rond(d.t2),
        kwh_dal: d.t1 === null ? null : rond(d.t1),
        terug_normaal: d.r2 === null ? null : rond(d.r2),
        terug_dal: d.r1 === null ? null : rond(d.r1),
        geschat: g.geschat ? 1 : 0,
        temp_gem: null, temp_min: null, temp_max: null,
      });
    }
    if (d.gas !== null) {
      const om7 = op(per.get(dag), 7 * 60);
      const om23 = op(per.get(dag), 23 * 60);
      const dagdeel = om7 && om23 ? verschil(om7, om23, 'gas') : null;
      gas.push({
        datum: dag,
        m3: rond(d.gas),
        m3_dag: dagdeel === null ? null : rond(dagdeel),
        m3_nacht: dagdeel === null ? null : rond(d.gas - dagdeel),
        euro: null,
        temp_gem: null, temp_min: null, temp_max: null,
        geschat_uren: g.geschat ? 1 : 0,
      });
    }
  }
  const meldingen = [];
  if (wissels.length) meldingen.push(`Meterstand daalt op ${wissels.join(', ')} (meterwissel?); die ${wissels.length === 1 ? 'dag is' : 'dagen zijn'} overgeslagen.`);
  const oud = onvolledig.filter((d) => d !== dagen[dagen.length - 1]);
  if (oud.length) meldingen.push(`${oud.length} ${oud.length === 1 ? 'dag' : 'dagen'} zonder begin- of eindstand overgeslagen (${oud.slice(0, 3).join(', ')}${oud.length > 3 ? ', …' : ''}).`);
  return { stroom, gas, meldingen, laatste: laatsteMeting(per) };
}

/** Meest recente meting: {dag, min}. */
export function laatsteMeting(per) {
  const dagen = [...per.keys()].sort();
  if (!dagen.length) return null;
  const dag = dagen[dagen.length - 1];
  const lijst = per.get(dag);
  return { dag, min: lijst[lijst.length - 1].min };
}

/**
 * Verbruik per uur van één dag: [{uur, sleutel, stroom, terug, gas, tot}] (null waar een stand ontbreekt).
 * fix-32: is het uur nog niet af (geen stand op het volgende hele uur en geen latere meting), dan telt het
 * tot de laatste meting binnen dat uur; tot = minuut van die meting (anders null).
 */
export function urenVanDag(per, dag) {
  const vandaag = per.get(dag) || [];
  const morgen = per.get(volgendeDag(dag)) || [];
  const laatsteVandaag = vandaag.length && !morgen.length ? vandaag[vandaag.length - 1] : null;
  const uit = [];
  for (let uur = 0; uur < 24; uur++) {
    const a = op(vandaag, uur * 60);
    let b = uur === 23 ? op(morgen, 0) : op(vandaag, (uur + 1) * 60);
    let tot = null;
    if (a && !b && laatsteVandaag && laatsteVandaag.min > a.min && laatsteVandaag.min < (uur + 1) * 60) {
      b = laatsteVandaag;
      tot = laatsteVandaag.min;
    }
    const v = (r) => (a && b ? verschil(a, b, r) : null);
    const som = (x, y) => (x === null && y === null ? null : rond(Math.max(0, (x ?? 0) + (y ?? 0))));
    const gasUur = v('gas');
    uit.push({
      uur,
      sleutel: String(uur),
      stroom: som(v('t1'), v('t2')),
      terug: som(v('r1'), v('r2')),
      gas: gasUur === null ? null : rond(Math.max(0, gasUur)),
      tot,
    });
  }
  return uit;
}

/** fix-32: totaal van de uren (alleen uren met een meting): {stroom, terug, gas, uren}. */
export function somVanUren(uren) {
  const tel = (k) => {
    const w = uren.map((u) => u[k]).filter((x) => x !== null);
    return w.length ? rond(w.reduce((a, b) => a + b, 0)) : null;
  };
  return { stroom: tel('stroom'), terug: tel('terug'), gas: tel('gas'), uren: uren.filter((u) => u.stroom !== null || u.gas !== null).length };
}

/**
 * fix-35: gemiddeld vermogen (W) tussen opeenvolgende standen van één dag: [{van, tot, afname, terug}] (minuten).
 * Tot 60 minuten tussen twee standen telt als gemiddelde; een groter gat of een dalende stand blijft leeg.
 */
export function vermogenVanDag(per, dag) {
  const lijst = (per.get(dag) || []).map((x) => ({ min: x.min, w: x.w }));
  const middernacht = op(per.get(volgendeDag(dag)), 0);
  if (middernacht) lijst.push({ min: 24 * 60, w: middernacht.w });
  const uit = [];
  for (let i = 1; i < lijst.length; i++) {
    const a = lijst[i - 1];
    const b = lijst[i];
    const duur = b.min - a.min;
    const watt = (x, y) => {
      const v = [verschil(a, b, x), verschil(a, b, y)];
      if (duur > 60 || v.every((z) => z === null) || v.some((z) => z !== null && z < -0.0005)) return null;
      return Math.round((Math.max(0, (v[0] ?? 0) + (v[1] ?? 0)) * 60000) / duur);
    };
    uit.push({ van: a.min, tot: b.min, afname: watt('t1', 't2'), terug: watt('r1', 'r2') });
  }
  return uit;
}
