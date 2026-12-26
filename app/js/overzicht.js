// fix-36: vulDagenAan vult ook een dag aan waarvan alleen gas of alleen stroom al bekend is.
// fix-35: rekenregels voor de kaart "Stroom en gas uit de P1-meter": week, maand en jaar met vergelijking.
// Dit bestand rekent alleen. Dagrijen: {datum, stroom, terug, gas} (null = geen meting).
// Regels (ook in docs/rekenregels.md):
// - Week = maandag t/m zondag, een staaf per dag. Maand = een staaf per dag. Jaar = een staaf per maand.
// - Vergelijken: week met de week ervoor, maand en jaar met dezelfde dagen een jaar eerder. Alleen dagen die in
//   beide periodes gemeten en voorbij zijn tellen mee, zodat een halve maand niet tegen een hele wordt gezet.

export const SOORTEN = ['dag', 'week', 'maand', 'jaar'];
const VELDEN = ['stroom', 'terug', 'gas'];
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

const tel = (rijen, k) => {
  const w = rijen.map((r) => r[k]).filter((v) => v !== null && v !== undefined);
  return w.length ? rond(w.reduce((a, b) => a + b, 0)) : null;
};
const totalen = (rijen) => Object.fromEntries(VELDEN.map((k) => [k, tel(rijen, k)]));

/** Opgeslagen dagrijen van stroom en gas samenvoegen tot een Map datum -> {datum, stroom, terug, gas}. */
export function voegDragers(stroomRijen, gasRijen) {
  const per = new Map();
  const pak = (d) => {
    if (!per.has(d)) per.set(d, { datum: d, stroom: null, terug: null, gas: null });
    return per.get(d);
  };
  const som = (a, b) => ((a ?? null) === null && (b ?? null) === null ? null : (a ?? 0) + (b ?? 0));
  for (const r of stroomRijen) {
    const x = pak(r.datum);
    x.stroom = som(r.kwh_normaal, r.kwh_dal);
    x.terug = som(r.terug_normaal, r.terug_dal);
  }
  for (const r of gasRijen) pak(r.datum).gas = r.m3 ?? null;
  return per;
}

/** Vult ontbrekende dagen en ontbrekende velden aan uit extra; bestaande waarden blijven staan. Wijzigt dagen. */
export function vulDagenAan(dagen, extra) {
  for (const [d, r] of extra) {
    const x = dagen.get(d);
    if (!x) { dagen.set(d, r); continue; }
    for (const k of VELDEN) if ((x[k] ?? null) === null) x[k] = r[k];
  }
  return dagen;
}

/** Staven en totalen van een week, maand of jaar. vandaag krijgt lopend: true (nog niet voorbij). */
export function periodeOverzicht(per, soort, dag, vandaag) {
  const { van, tot } = bereik(soort, dag);
  const dagen = [];
  for (let d = van; d <= tot; d = plusDagen(d, 1)) dagen.push(per.get(d) || { datum: d, stroom: null, terug: null, gas: null });
  let rijen;
  if (soort === 'jaar') {
    rijen = Array.from({ length: 12 }, (_, i) => {
      const sleutel = `${van.slice(0, 4)}-${String(i + 1).padStart(2, '0')}`;
      return { sleutel, ...totalen(dagen.filter((d) => d.datum.startsWith(sleutel))), lopend: vandaag.startsWith(sleutel) };
    });
  } else {
    rijen = dagen.map((d) => ({ sleutel: d.datum, stroom: d.stroom, terug: d.terug, gas: d.gas, lopend: d.datum === vandaag }));
  }
  const vergelijk = {};
  for (const k of ['stroom', 'gas']) {
    let nu = 0; let toen = 0; let n = 0;
    for (const d of dagen) {
      if (d.datum >= vandaag || d[k] === null) continue;
      const ander = soort === 'week' ? plusDagen(d.datum, -7) : plusMaanden(d.datum, -12);
      if (d.datum.endsWith('-02-29') && soort !== 'week') continue; // bestaat een jaar eerder niet
      const v = per.get(ander)?.[k] ?? null;
      if (v === null) continue;
      nu += d[k]; toen += v; n += 1;
    }
    vergelijk[k] = n && toen > 0 ? { pct: (nu / toen - 1) * 100, dagen: n } : null;
  }
  return { van, tot, rijen, totaal: totalen(dagen), vergelijk };
}
