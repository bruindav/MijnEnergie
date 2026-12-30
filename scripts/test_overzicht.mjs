// fix-40: stroomkosten (marktprijs, totaalprijs) en gaskosten totaalprijs.
// fix-39: vergelijking altijd met een jaar eerder, kosten/graaddagen, gaten en periode alles.
// fix-35: test van vermogenVanDag (p1.js) en overzicht.js. Draaien: node scripts/test_overzicht.mjs
import assert from 'node:assert/strict';
import { schoneMetingen, vermogenVanDag } from '../app/js/p1.js';
import { maandOverJaren } from '../app/js/bereken.js';
import { bereik, schuif, periodeOverzicht, voegDragers, plusDagen, jaarEerder, reeksen, vulDagenAan } from '../app/js/overzicht.js';
import { vulKosten, schoneStroomhistorie } from '../app/js/dagkosten.js';

// Vermogen: 0,1 kWh per kwartier = 400 W; teruglevering 0,05 kWh = 200 W; gat van 75 minuten is leeg.
{
  const s = (t2, r2) => ({ t1: 10, t2, r1: 0, r2, gas: 1 });
  const per = schoneMetingen([
    { dag: '2027-01-10', kwartieren: { q0000: s(1, 0), q0015: s(1.1, 0.05), q0130: s(1.6, 0.05), q2345: s(9, 1) } },
    { dag: '2027-01-11', kwartieren: { q0000: s(9.2, 1) } },
  ]);
  const v = vermogenVanDag(per, '2027-01-10');
  assert.deepEqual(v[0], { van: 0, tot: 15, afname: 400, terug: 200 });
  assert.equal(v[1].afname, null);
  assert.deepEqual(v.at(-1), { van: 1425, tot: 1440, afname: 800, terug: 0 });
  assert.deepEqual(vermogenVanDag(per, '2027-05-01'), []);
}
// Meterwissel: dalende stand geeft geen (negatief) vermogen.
{
  const per = schoneMetingen([{ dag: '2027-01-10', kwartieren: { q0000: { t1: 5, t2: 5 }, q0015: { t1: 0, t2: 0 } } }]);
  assert.equal(vermogenVanDag(per, '2027-01-10')[0].afname, null);
}
// Periodes, ook over de jaarwisseling en met schrikkeljaar.
assert.deepEqual(bereik('week', '2027-01-01'), { van: '2026-12-28', tot: '2027-01-03' });
assert.deepEqual(bereik('week', '2027-01-03'), { van: '2026-12-28', tot: '2027-01-03' });
assert.deepEqual(bereik('maand', '2028-02-10'), { van: '2028-02-01', tot: '2028-02-29' });
assert.equal(schuif('maand', '2027-03-31', -1), '2027-02-28');
assert.equal(schuif('jaar', '2028-02-29', -1), '2027-02-28');
// Overzicht: vergelijkt alleen afgesloten dagen die in beide periodes bestaan.
{
  const stroom = []; const gas = [];
  for (let d = '2025-12-01'; d <= '2026-12-25'; d = plusDagen(d, 1)) {
    const f = d >= '2026-12-01' ? 0.5 : 1;
    if (d !== '2025-12-03') stroom.push({ datum: d, kwh_normaal: 6 * f, kwh_dal: 4 * f, terug_normaal: 1, terug_dal: null });
    gas.push({ datum: d, m3: 2 * f });
  }
  const o = periodeOverzicht(voegDragers(stroom, gas), 'maand', '2026-12-25', '2026-12-25');
  assert.equal(o.rijen.length, 31);
  assert.equal(o.totaal.stroom, 125);
  assert.deepEqual(o.vergelijk.stroom, { pct: -50, dagen: 23 });
  assert.deepEqual(o.vergelijk.gas, { pct: -50, dagen: 24 });
  assert.equal(o.rijen[24].lopend, true);
  assert.equal(o.rijen[25].stroom, null);
  const j = periodeOverzicht(voegDragers(stroom, gas), 'jaar', '2026-12-25', '2026-12-25');
  assert.equal(j.rijen[0].gas, 62);
  assert.equal(j.rijen.length, 12);
}
// fix-39: vergelijkdag: week op weekdag, anders op datum; 29 februari bestaat een jaar eerder niet.
assert.equal(jaarEerder('week', '2026-12-28'), '2025-12-29');
assert.equal(jaarEerder('maand', '2026-12-28'), '2025-12-28');
assert.equal(jaarEerder('dag', '2028-02-29'), null);
assert.deepEqual(reeksen(['2026-12-05', '2026-12-06', '2026-12-09']), [['2026-12-05', '2026-12-06'], ['2026-12-09', '2026-12-09']]);
{
  const stroom = []; const gas = [];
  for (let d = '2025-01-01'; d <= '2026-12-27'; d = plusDagen(d, 1)) {
    const nu = d >= '2026-01-01';
    if (!(d >= '2026-12-05' && d <= '2026-12-21')) stroom.push({ datum: d, kwh_normaal: 6, kwh_dal: 4, terug_normaal: null, terug_dal: null });
    // Vanaf 26 december (P1-meter) geen kosten en nog geen temperatuur.
    const p1 = d >= '2026-12-26';
    gas.push({ datum: d, m3: nu ? 3 : 2, euro: p1 ? null : (nu ? 1.5 : 0.5), temp_gem: p1 ? null : 8, temp_min: null, temp_max: null });
  }
  const per = voegDragers(stroom, gas);
  vulDagenAan(per, new Map([['2026-12-28', { datum: '2026-12-28', stroom: 1, terug: 0, gas: 0.5 }]]));
  const o = periodeOverzicht(per, 'jaar', '2026-12-28', '2026-12-28', '2026-12-27');
  assert.equal(o.totaal.gas, 361 * 3 + 0.5); // vandaag telt mee in het totaal
  assert.equal(Math.round(o.vergelijk.gas.pct), 50); // maar niet in de vergelijking
  assert.equal(o.vergelijk.gas.dagen, 361);
  assert.equal(o.vergelijk.stroom.dagen, 361 - 17);
  assert.equal(Math.round(o.vergelijk.stroom.pct), 0); // het gat trekt het percentage niet omlaag
  assert.deepEqual(reeksen(o.gaten.stroom), [['2026-12-05', '2026-12-21']]);
  assert.deepEqual(o.gaten.gas, []);
  assert.equal(o.aantal.euro, 359);
  assert.equal(Math.round(o.vergelijk.euro.pct), 200);
  assert.equal(o.gasprijs.nu.toFixed(3), '0.500');
  assert.equal(o.gasprijs.toen.toFixed(3), '0.250');
  assert.equal(o.totaal.graaddagen, 3590);
  assert.equal(o.totaal.m3gd.toFixed(3), '0.300'); // alleen dagen met gas én temperatuur
  assert.equal(o.rijen[0].vorig.sleutel, '2025-01');
  assert.equal(o.rijen[0].vorig.gas, 62);
  const w = periodeOverzicht(per, 'week', '2026-12-23', '2026-12-28', '2026-12-27');
  assert.equal(w.rijen[0].sleutel, '2026-12-21');
  assert.equal(w.rijen[0].vorig.sleutel, '2025-12-22');
  assert.equal(w.rijen[0].stroom, null);
  const a = periodeOverzicht(per, 'alles', '2026-12-28', '2026-12-28', '2026-12-27');
  assert.equal(a.rijen.length, 24);
  assert.equal(a.vergelijk.gas, null);
  // Zonder P1-meter loopt de verwachting tot de laatste dag met data: geen gat na het bestand.
  const zonder = periodeOverzicht(voegDragers([], gas.filter((g) => g.datum <= '2026-11-30')), 'jaar', '2026-11-30', '2026-12-28');
  assert.deepEqual(zonder.gaten, { stroom: [], gas: [] });
}
// fix-39: maandtabel: een halve maand niet tegen een hele zetten; m³ per graaddag zonder dagen zonder temperatuur.
{
  const dagen = [];
  for (const jaar of [2025, 2026]) {
    for (let d = 1; d <= (jaar === 2025 ? 31 : 10); d++) {
      const metT = !(jaar === 2026 && d > 8);
      dagen.push({ datum: `${jaar}-12-${String(d).padStart(2, '0')}`, jaar, maand: 12, m3: jaar === 2025 ? 2 : 3, m3_nacht: null, graaddagen: metT ? 10 : null });
    }
  }
  const [oud, nieuw] = maandOverJaren(dagen, 12);
  assert.equal(oud.m3_vs_vorig_pct, null);
  assert.equal(nieuw.m3_vs_vorig_pct, 50);
  assert.equal(nieuw.m3_per_graaddag, 0.3);
}
// fix-40: kosten per dag.
{
  const bijna = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} != ${b}`);
  const h = schoneStroomhistorie({ bron: 'test', dagen: {
    '2025-12-01': [0.1, 0.1, 0.1], '2026-12-01': [0.1, 0.12, 0.05], '2026-12-05': [0.08, null, 0.08], '2022-08-01': [0.4, 0.4, 0.4],
    '2026-12-02': ['x', 1, 1], fout: [1, 1, 1], '2026-12-03': [99, 1, 1],
  } });
  assert.deepEqual([...h.per.keys()], ['2025-12-01', '2026-12-01', '2026-12-05', '2022-08-01']);
  assert.equal(schoneStroomhistorie({ dagen: {} }), null);
  assert.equal(schoneStroomhistorie(null), null);
  const s = (datum, n, d, t = null) => ({ datum, kwh_normaal: n, kwh_dal: d, terug_normaal: t, terug_dal: null });
  const dagen = voegDragers(
    [s('2022-08-01', 1, 0), s('2025-12-01', 6, 4), s('2026-12-01', 6, 4), s('2026-12-02', 6, 4), s('2026-12-05', 1, 9, 2)],
    [{ datum: '2025-12-01', m3: 4, euro: 1 }, { datum: '2026-12-01', m3: 5, euro: 2 }, { datum: '2026-12-02', m3: 5, euro: null }],
  );
  vulKosten(dagen, { stroom: h.per, opslagStroom: 0.02, opslagGas: 0.1, ebStroom: () => 0.11, ebGas: () => 0.7 });
  bijna(dagen.get('2026-12-01').stroomEuro, (6 * 0.12 + 4 * 0.05) * 1.21);
  bijna(dagen.get('2026-12-01').stroomTotaal, (6 * 0.12 + 4 * 0.05) * 1.21 + 10 * 0.13);
  bijna(dagen.get('2022-08-01').stroomEuro, 0.4 * 1.09);
  bijna(dagen.get('2026-12-05').stroomEuro, 8 * 0.08 * 1.21); // teruglevering verrekend
  bijna(dagen.get('2026-12-05').stroomTotaal, 8 * 0.08 * 1.21 + 8 * 0.13);
  assert.equal(dagen.get('2026-12-02').stroomEuro, null); // geen prijs bekend
  bijna(dagen.get('2026-12-01').gasTotaal, 2 + 5 * 0.8);
  assert.equal(dagen.get('2026-12-02').gasTotaal, null);
  const o = periodeOverzicht(dagen, 'maand', '2026-12-05', '2026-12-31');
  assert.equal(o.aantal.stroomEuro, 2); assert.equal(o.aantal.stroom, 3);
  assert.equal(o.vergelijk.stroomEuro.dagen, 1);
  assert.equal(o.vergelijk.gasTotaal.dagen, 1);
  bijna(o.gemPrijs.gasTotaal, 6 / 5);
  // zonder prijzen en tarieven blijven de kosten leeg
  const kaal = vulKosten(voegDragers([s('2026-12-01', 6, 4)], []), { stroom: null, ebStroom: null, ebGas: null });
  assert.equal(kaal.get('2026-12-01').stroomEuro, null);
}
console.log('test_overzicht: alle tests geslaagd');
