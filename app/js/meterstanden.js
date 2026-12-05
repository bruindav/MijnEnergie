// fix-6: meterstanden (cumulatieve tellerstanden per datum) omzetten naar verbruik per dag.
//
// Invoer: standen [{datum, waarden: [r1, r2, ...]}] voor een vaste set registers
// (stroom: normaal, dal, teruglevering normaal, teruglevering dal; gas: m³).
// De stand op datum D geldt als begin van die dag, dus verbruik(D) = stand(D+1) − stand(D).
//
// Regels (zie docs/rekenregels.md):
// - Regels met alleen nullen tellen niet als stand; ze wijzen vaak op een meterwissel.
// - Meerdere standen op één datum: de laagste die niet lager is dan de vorige stand
//   (de vroegste van die dag). De hoogste van die dag wordt onthouden voor een meterwissel.
// - Daalt een register: meterwissel. Verbruik = rest op de oude meter (hoogste − gekozen stand
//   van die dag) + de nieuwe stand (nieuwe meter begint bij 0). De dag wordt als geschat gemarkeerd.
// - Een gat van meerdere dagen met verbruik wordt gelijk over die dagen verdeeld (geschat).
// - Een gat van meer dan 3 dagen zonder enige toename geldt als ontbrekende data: die dagen
//   krijgen geen waarde (anders zou de app 0 verbruik tonen).

const DAG = 86400000;
const t = (datum) => Date.parse(`${datum}T00:00:00Z`);
const datumVan = (ms) => new Date(ms).toISOString().slice(0, 10);
const som = (v) => v.reduce((a, b) => a + b, 0);
const rond = (v) => Math.round(v * 1000) / 1000;

/**
 * Zet standen om naar dagwaarden. Geeft {dagen: [{datum, waarden, geschat}], meldingen}.
 */
export function standenNaarDagen(standen) {
  const meldingen = [];
  const perDatum = new Map();
  let nulRegels = 0;
  for (const s of standen) {
    if (s.waarden.every((w) => w === 0)) { nulRegels++; continue; }
    if (!perDatum.has(s.datum)) perDatum.set(s.datum, []);
    perDatum.get(s.datum).push(s.waarden);
  }
  const datums = [...perDatum.keys()].sort();
  if (datums.length < 2) throw new Error('te weinig meterstanden om verbruik te berekenen (minstens twee datums nodig).');

  // 1. Per datum één stand kiezen.
  const reeks = [];
  let vorige = null;
  let dubbelAfwijkend = 0;
  for (const d of datums) {
    const kandidaten = perDatum.get(d);
    const uniek = [...new Map(kandidaten.map((k) => [k.join(';'), k])).values()];
    if (uniek.length > 1) dubbelAfwijkend++;
    const passend = vorige ? uniek.filter((k) => k.every((w, i) => w >= vorige[i])) : uniek;
    const keuzeUit = passend.length ? passend : uniek;
    const gekozen = keuzeUit.reduce((a, b) => (som(b) < som(a) ? b : a));
    const hoogste = keuzeUit.reduce((a, b) => (som(b) > som(a) ? b : a));
    reeks.push({ datum: d, stand: gekozen, hoogste });
    vorige = gekozen;
  }
  if (dubbelAfwijkend) meldingen.push(`${dubbelAfwijkend} datums met meerdere verschillende standen; steeds de vroegste gebruikt.`);
  if (nulRegels) meldingen.push(`${nulRegels} regels met alleen nullen overgeslagen.`);

  // 2. Verschillen tussen opeenvolgende standen.
  const dagen = [];
  const wissels = [];
  const verdeeld = [];
  const ontbrekend = [];
  for (let i = 0; i < reeks.length - 1; i++) {
    const a = reeks[i];
    const b = reeks[i + 1];
    const n = Math.round((t(b.datum) - t(a.datum)) / DAG);
    const wissel = b.stand.some((w, k) => w < a.stand[k]);
    if (wissel) {
      const delta = b.stand.map((w, k) => (a.hoogste[k] - a.stand[k]) + w);
      wissels.push(b.datum);
      // Onbekend wanneer de nieuwe meter begon: alles op de laatste dag vóór de nieuwe stand.
      for (let j = 0; j < n - 1; j++) ontbrekend.push(datumVan(t(a.datum) + j * DAG));
      dagen.push({ datum: datumVan(t(b.datum) - DAG), waarden: delta.map(rond), geschat: true });
      continue;
    }
    const delta = b.stand.map((w, k) => w - a.stand[k]);
    if (n === 1) {
      dagen.push({ datum: a.datum, waarden: delta.map(rond), geschat: false });
    } else if (som(delta) === 0 && n > 3) {
      for (let j = 0; j < n; j++) ontbrekend.push(datumVan(t(a.datum) + j * DAG));
    } else {
      for (let j = 0; j < n; j++) dagen.push({ datum: datumVan(t(a.datum) + j * DAG), waarden: delta.map((v) => rond(v / n)), geschat: true });
      verdeeld.push(`${a.datum} t/m ${datumVan(t(b.datum) - DAG)}`);
    }
  }
  if (wissels.length) meldingen.push(`Meterwissel herkend op ${wissels.join(', ')}; verbruik rond de wissel is geschat.`);
  if (verdeeld.length) meldingen.push(`Geen dagstanden in ${verdeeld.length} ${verdeeld.length === 1 ? 'periode' : 'periodes'} (${verdeeld.slice(0, 3).join('; ')}${verdeeld.length > 3 ? '; …' : ''}); verbruik gelijk over die dagen verdeeld.`);
  if (ontbrekend.length) meldingen.push(`${ontbrekend.length} dagen zonder bruikbare standen (${ontbrekend[0]} t/m ${ontbrekend[ontbrekend.length - 1]}); die blijven leeg.`);
  return { dagen, meldingen };
}
