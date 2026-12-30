// fix-40: ook stroomkosten en totaalprijs van gas en stroom (gevuld door dagkosten.js).
// fix-39: één overzicht voor alle data (import en P1-meter): kosten, temperatuur en graaddagen erbij, altijd
//         naast dezelfde periode een jaar eerder (ook per week), periode "alles", en gaten in de metingen.
// fix-36: vulDagenAan vult ook een dag aan waarvan alleen gas of alleen stroom al bekend is.
// fix-35: rekenregels voor week, maand en jaar met vergelijking.
// Dit bestand rekent alleen. Dagrijen: {datum, stroom, dal, terug, gas, euro, stroomEuro, stroomTotaal, gasTotaal, temp, temp_min, temp_max} (null = onbekend).
// Regels (ook in docs/rekenregels.md):
// - Week = maandag t/m zondag, een staaf per dag. Maand = een staaf per dag. Jaar en alles = een staaf per maand.
// - Vergelijken gaat altijd met een jaar eerder: dezelfde datums, bij een week dezelfde weekdagen (364 dagen terug).
//   Alleen dagen die in beide periodes bekend en voorbij zijn tellen mee in het percentage.

export const SOORTEN = ['dag', 'week', 'maand', 'jaar', 'alles'];
const VELDEN = ['stroom', 'dal', 'terug', 'gas', 'euro', 'temp', 'temp_min', 'temp_max', 'stroomEuro', 'stroomTotaal', 'gasTotaal'];
const leeg = (datum) => ({ datum, ...Object.fromEntries(VELDEN.map((k) => [k, null])) });
const rond = (v) => Math.round(v * 1000) / 1000;
const datum = (s) => new Date(`${s}T12:00:00Z`);
const iso = (d) => d.toISOString().slice(0, 10);

export function plusDagen(dag, n) {
  const d = datum(dag);
  d.setUTCDate(d.getUTCDate() + n);
  return iso(d);
}

/** Zelfde dag n maanden verder; 31 maart min 1 maand wordt de laatste dag van februari. */
export function plusMaanden(dag, n) {
  const [j, m, d] = dag.split('-').map(Number);
  const laatste = new Date(Date.UTC(j, m - 1 + n + 1, 0, 12));
  return iso(new Date(Date.UTC(laatste.getUTCFullYear(), laatste.getUTCMonth(), Math.min(d, laatste.getUTCDate()), 12)));
}

/** Eerste en laatste dag van de periode waar dag in valt. */
export function bereik(soort, dag) {
  if (soort === 'week') {
    const van = plusDagen(dag, -((datum(dag).getUTCDay() + 6) % 7));
    return { van, tot: plusDagen(van, 6) };
  }
  if (soort === 'maand') {
    const van = `${dag.slice(0, 7)}-01`;
    return { van, tot: plusDagen(plusMaanden(van, 1), -1) };
  }
  if (soort === 'jaar') return { van: `${dag.slice(0, 4)}-01-01`, tot: `${dag.slice(0, 4)}-12-31` };
  return { van: dag, tot: dag };
}

export function schuif(soort, dag, stap) {
  if (soort === 'week') return plusDagen(dag, 7 * stap);
  if (soort === 'maand') return plusMaanden(dag, stap);
  if (soort === 'jaar') return plusMaanden(dag, 12 * stap);
  return plusDagen(dag, stap);
}

const bekend = (v) => v !== null && v !== undefined;
const tel = (rijen, k) => {
  const w = rijen.map((r) => r[k]).filter(bekend);
  return w.length ? rond(w.reduce((a, b) => a + b, 0)) : null;
};
const gemiddeld = (rijen, k) => {
  const w = rijen.map((r) => r[k]).filter(bekend);
  return w.length ? w.reduce((a, b) => a + b, 0) / w.length : null;
};
/** Verbruik en kosten opgeteld, temperaturen gemiddeld. */
const totalen = (rijen) => Object.fromEntries(VELDEN.map((k) => [k, k.startsWith('temp') ? gemiddeld(rijen, k) : tel(rijen, k)]));
const graaddagen = (d) => Math.max(0, 18 - d.temp);

/** Zelfde dag een jaar eerder; bij een week dezelfde weekdag. null voor 29 februari (bestaat dan niet). */
export function jaarEerder(soort, dag) {
  if (soort === 'week') return plusDagen(dag, -364);
  return dag.endsWith('-02-29') ? null : plusMaanden(dag, -12);
}

/** Opgeslagen dagrijen van stroom en gas samenvoegen tot een Map datum -> dagrij. */
export function voegDragers(stroomRijen, gasRijen) {
  const per = new Map();
  const pak = (d) => {
    if (!per.has(d)) per.set(d, leeg(d));
    return per.get(d);
  };
  const som = (a, b) => ((a ?? null) === null && (b ?? null) === null ? null : (a ?? 0) + (b ?? 0));
  const temp = (x, r) => { x.temp = r.temp_gem ?? null; x.temp_min = r.temp_min ?? null; x.temp_max = r.temp_max ?? null; };
  for (const r of stroomRijen) {
    const x = pak(r.datum);
    x.stroom = som(r.kwh_normaal, r.kwh_dal);
    x.dal = r.kwh_dal ?? null;
    x.terug = som(r.terug_normaal, r.terug_dal);
    temp(x, r);
  }
  for (const r of gasRijen) {
    const x = pak(r.datum);
    x.gas = r.m3 ?? null;
    x.euro = r.euro ?? null;
    if (bekend(r.temp_gem)) temp(x, r);
  }
  return per;
}

/** Vult ontbrekende dagen en ontbrekende velden aan uit extra; bestaande waarden blijven staan. Wijzigt dagen. */
export function vulDagenAan(dagen, extra) {
  for (const [d, r] of extra) {
    const x = dagen.get(d);
    if (!x) { dagen.set(d, r); continue; }
    for (const k of VELDEN) if (!bekend(x[k]) && bekend(r[k])) x[k] = r[k];
  }
  return dagen;
}

/** Aaneengesloten reeksen uit een gesorteerde lijst datums: [[van, tot], ...]. */
export function reeksen(datums) {
  const uit = [];
  for (const d of datums) {
    const laatste = uit.at(-1);
    if (laatste && plusDagen(laatste[1], 1) === d) laatste[1] = d; else uit.push([d, d]);
  }
  return uit;
}

/**
 * Staven, totalen, vergelijking en gaten van een periode.
 * vandaag: krijgt lopend: true en telt niet mee in de vergelijking.
 * compleetTot: laatste dag waarvoor metingen verwacht worden (P1-meter: gisteren); anders per drager de laatste dag met data.
 */
export function periodeOverzicht(per, soort, dag, vandaag, compleetTot = null) {
  const datums = [...per.keys()].sort();
  let { van, tot } = bereik(soort, dag);
  if (soort === 'alles') { van = `${(datums[0] || dag).slice(0, 7)}-01`; tot = bereik('maand', datums.at(-1) || dag).tot; }
  const dagen = [];
  for (let d = van; d <= tot; d = plusDagen(d, 1)) dagen.push(per.get(d) || leeg(d));

  let rijen;
  if (soort === 'jaar' || soort === 'alles') {
    const maanden = new Map();
    for (const d of dagen) {
      const m = d.datum.slice(0, 7);
      if (!maanden.has(m)) maanden.set(m, []);
      maanden.get(m).push(d);
    }
    rijen = [...maanden].map(([sleutel, lijst]) => {
      const r = { sleutel, ...totalen(lijst), lopend: vandaag.startsWith(sleutel), vorig: null };
      if (soort === 'jaar') {
        const toen = `${Number(sleutel.slice(0, 4)) - 1}${sleutel.slice(4)}`;
        r.vorig = { sleutel: toen, ...totalen(datums.filter((d) => d.startsWith(toen)).map((d) => per.get(d))) };
      }
      return r;
    });
  } else {
    rijen = dagen.map((d) => {
      const toen = jaarEerder(soort, d.datum);
      return { ...d, sleutel: d.datum, lopend: d.datum === vandaag, vorig: toen ? { ...(per.get(toen) || leeg(toen)), sleutel: toen } : null };
    });
  }

  const voorbij = dagen.filter((d) => d.datum < vandaag);
  // Dagen met alle gevraagde velden, nu en een jaar eerder.
  const paren = (velden) => {
    if (soort === 'alles') return [];
    const heeft = (d) => d && velden.every((k) => bekend(d[k]));
    return voorbij.map((d) => [d, per.get(jaarEerder(soort, d.datum))]).filter(([nu, toen]) => heeft(nu) && heeft(toen));
  };
  const verschil = (velden, waarde) => {
    const p = paren(velden);
    const nu = waarde(p.map((x) => x[0]));
    const toen = waarde(p.map((x) => x[1]));
    return p.length && nu !== null && toen > 0 ? { pct: (nu / toen - 1) * 100, dagen: p.length } : null;
  };
  const somGd = (lijst) => lijst.reduce((a, d) => a + graaddagen(d), 0);
  // Onder 5 graaddagen zegt m³ per graaddag niets (zie docs/rekenregels.md).
  const perGd = (lijst) => { const g = somGd(lijst); return g >= 5 ? lijst.reduce((a, d) => a + d.gas, 0) / g : null; };
  const prijs = (lijst) => { const m = tel(lijst, 'gas'); return m > 0 ? tel(lijst, 'euro') / m : null; };
  const metTemp = voorbij.filter((d) => bekend(d.temp));
  const metGasTemp = metTemp.filter((d) => bekend(d.gas));
  const metKosten = voorbij.filter((d) => bekend(d.euro) && bekend(d.gas));
  const kostenParen = paren(['euro', 'gas']);
  const KOSTEN = ['stroomEuro', 'stroomTotaal', 'gasTotaal']; // fix-40

  const gaten = {};
  for (const k of ['stroom', 'gas']) {
    const van1 = datums.find((d) => bekend(per.get(d)[k]));
    const laatste = datums.findLast((d) => d < vandaag && bekend(per.get(d)[k]));
    const eind = compleetTot ?? laatste;
    gaten[k] = van1 ? voorbij.filter((d) => d.datum >= van1 && d.datum <= eind && !bekend(d[k])).map((d) => d.datum) : [];
  }
  return {
    van,
    tot,
    rijen,
    totaal: { ...totalen(dagen), graaddagen: metTemp.length ? somGd(metTemp) : null, m3gd: perGd(metGasTemp) },
    aantal: {
      stroom: voorbij.filter((d) => bekend(d.stroom)).length, gas: voorbij.filter((d) => bekend(d.gas)).length,
      euro: metKosten.length, graaddagen: metTemp.length, m3gd: metGasTemp.length,
      ...Object.fromEntries(KOSTEN.map((k) => [k, voorbij.filter((d) => bekend(d[k])).length])),
    },
    vergelijk: {
      stroom: verschil(['stroom'], (l) => tel(l, 'stroom')),
      gas: verschil(['gas'], (l) => tel(l, 'gas')),
      euro: verschil(['euro', 'gas'], (l) => tel(l, 'euro')),
      ...Object.fromEntries(KOSTEN.map((k) => [k, verschil([k], (l) => tel(l, k))])),
      graaddagen: verschil(['temp'], somGd),
      m3gd: verschil(['gas', 'temp'], perGd),
    },
    // Gemiddelde gasprijs over dagen met kosten; toen over dezelfde dagen een jaar eerder.
    gasprijs: { nu: prijs(metKosten), dagen: metKosten.length, toen: prijs(kostenParen.map((x) => x[1])) },
    // fix-40: gemiddelde prijs per kWh of m³, over de dagen met die kosten (ook vandaag tot nu).
    gemPrijs: Object.fromEntries(KOSTEN.map((k) => {
      const l = dagen.filter((d) => bekend(d[k]));
      const n = tel(l, k === 'gasTotaal' ? 'gas' : 'stroom');
      return [k, n > 0 ? tel(l, k) / n : null];
    })),
    gaten,
  };
}
