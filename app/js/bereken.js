// fix-39: kerncijfers() vervallen; het overzicht rekent met overzicht.js. m³ per graaddag alleen over dagen met een
//         temperatuur, en de maandtabel vergelijkt alleen dagen die in beide jaren gemeten zijn (zelfde regels als het overzicht).
// fix-5: kerncijfers per gekozen jaar; onvolledig jaar tegen dezelfde periode een jaar eerder.
// fix-1: rekenregels voor het tabblad Verbruik (zie docs/rekenregels.md).

const som = (rijen, veld) => {
  let s = 0; let n = 0;
  for (const r of rijen) if (r[veld] !== null && r[veld] !== undefined) { s += r[veld]; n++; }
  return n ? s : null;
};
const gem = (rijen, veld) => {
  const metWaarde = rijen.filter((r) => r[veld] !== null && r[veld] !== undefined);
  return metWaarde.length ? som(metWaarde, veld) / metWaarde.length : null;
};

/** Telt dagen op tot één periode. */
export function telOp(sleutel, rijen) {
  const m3 = som(rijen, 'm3');
  const gd = som(rijen, 'graaddagen');
  const m3MetTemp = som(rijen.filter((r) => r.graaddagen !== null && r.graaddagen !== undefined), 'm3');
  const nacht = som(rijen, 'm3_nacht');
  return {
    sleutel,
    van: rijen[0].datum,
    tot: rijen[rijen.length - 1].datum,
    dagen: rijen.length,
    m3,
    m3_dag: som(rijen, 'm3_dag'),
    m3_nacht: nacht,
    nacht_pct: nacht !== null && m3 ? (nacht / m3) * 100 : null,
    euro: som(rijen, 'euro'),
    temp_gem: gem(rijen, 'temp_gem'),
    temp_min: gem(rijen, 'temp_min'),
    temp_max: gem(rijen, 'temp_max'),
    graaddagen: gd,
    // m³ per graaddag: verbruik gecorrigeerd voor het weer. Alleen zinvol bij genoeg graaddagen.
    m3_per_graaddag: gd && gd >= 5 && m3MetTemp !== null ? m3MetTemp / gd : null,
  };
}

const SLEUTELS = {
  dag: (d) => d.datum,
  week: (d) => d.week,
  maand: (d) => d.datum.slice(0, 7),
  jaar: (d) => String(d.jaar),
};

/** Groepeert dagen per dag/week/maand/jaar, in chronologische volgorde. */
export function perPeriode(dagen, soort) {
  const f = SLEUTELS[soort];
  const groepen = new Map();
  for (const d of dagen) {
    const k = f(d);
    if (!groepen.has(k)) groepen.set(k, []);
    groepen.get(k).push(d);
  }
  return [...groepen].map(([k, rijen]) => ({ ...telOp(k, rijen), jaar: rijen[0].jaar, maand: rijen[0].maand }));
}

function dagenInJaar(jaar) {
  return (jaar % 4 === 0 && jaar % 100 !== 0) || jaar % 400 === 0 ? 366 : 365;
}

/** Een jaar is "vol" als 1 jan en 31 dec aanwezig zijn en hooguit 10 dagen ontbreken. */
export function volleJaren(jaren) {
  return jaren.filter((j) => j.van.endsWith('-01-01') && j.tot.endsWith('-12-31')
    && j.dagen >= dagenInJaar(j.jaar) - 10);
}

/** Standaardjaar voor het tabblad Prijzen: het laatste volle jaar, anders het laatste jaar met data. */
export function standaardKernjaar(dagen) {
  const jaren = perPeriode(dagen, 'jaar');
  const vol = volleJaren(jaren);
  return (vol.length ? vol[vol.length - 1] : jaren[jaren.length - 1])?.jaar ?? null;
}

/** Per jaar de cijfers van één kalendermaand, met verschil t.o.v. hetzelfde maand een jaar eerder. */
export function maandOverJaren(dagen, maand) {
  const inMaand = dagen.filter((d) => d.maand === maand);
  const m3Op = new Map(inMaand.map((d) => [d.datum, d.m3]));
  return perPeriode(inMaand, 'jaar').map((r) => {
    let nu = 0; let toen = 0;
    for (const d of inMaand) {
      if (d.jaar !== r.jaar) continue;
      const v = m3Op.get(`${r.jaar - 1}${d.datum.slice(4)}`) ?? null;
      if (v === null || d.m3 === null) continue;
      nu += d.m3; toen += v;
    }
    return { ...r, m3_vs_vorig_pct: toen > 0 ? ((nu - toen) / toen) * 100 : null };
  });
}

export const MIN_DAGEN_MAAND = 25;
