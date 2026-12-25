// fix-35: test van vermogenVanDag (p1.js) en overzicht.js. Draaien: node scripts/test_overzicht.mjs
import assert from 'node:assert/strict';
import { schoneMetingen, vermogenVanDag } from '../app/js/p1.js';
import { bereik, schuif, periodeOverzicht, voegDragers, plusDagen } from '../app/js/overzicht.js';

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
console.log('test_overzicht: alle tests geslaagd');
