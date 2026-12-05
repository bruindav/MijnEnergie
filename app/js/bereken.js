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
    m3_per_graaddag: gd && gd >= 5 ? m3 / gd : null,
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

/** Kerncijfers: laatste volle jaar tegenover het jaar ervoor (als dat er is). */
export function kerncijfers(dagen) {
  const jaren = perPeriode(dagen, 'jaar');
  const vol = volleJaren(jaren);
  if (!vol.length) return null;
  const nu = vol[vol.length - 1];
  const vorig = jaren.find((j) => j.jaar === nu.jaar - 1) || null;
  const vergelijkbaar = vorig && vol.includes(vorig);
  const verschil = (veld) => (vergelijkbaar && nu[veld] !== null && vorig[veld])
    ? ((nu[veld] - vorig[veld]) / vorig[veld]) * 100 : null;
  return {
    nu,
    vorig: vergelijkbaar ? vorig : null,
    verschil: {
      m3: verschil('m3'),
      euro: verschil('euro'),
      graaddagen: verschil('graaddagen'),
      m3_per_graaddag: verschil('m3_per_graaddag'),
    },
  };
}

/** Per jaar de cijfers van één kalendermaand, met verschil t.o.v. hetzelfde maand een jaar eerder. */
export function maandOverJaren(dagen, maand) {
  const rijen = perPeriode(dagen.filter((d) => d.maand === maand), 'jaar');
  return rijen.map((r, i) => {
    const vorige = rijen[i - 1];
    const vergelijk = vorige && vorige.jaar === r.jaar - 1 ? vorige : null;
    return {
      ...r,
      m3_vs_vorig_pct: vergelijk && vergelijk.m3 ? ((r.m3 - vergelijk.m3) / vergelijk.m3) * 100 : null,
    };
  });
}

export const MIN_DAGEN_MAAND = 25;
