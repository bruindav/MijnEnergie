// fix-36: test van importplan.js en vulDagenAan. Draaien: node scripts/test_import.mjs   (verzonnen gegevens)
import assert from 'node:assert/strict';
import { maakImportPlan } from '../app/js/importplan.js';
import { vulDagenAan } from '../app/js/overzicht.js';

const dag = (datum, m3) => ({ datum, m3, m3_dag: null, m3_nacht: null, euro: null, temp_gem: null, temp_min: null, temp_max: null, geschat_uren: 0 });
const niets = { gas: [], gasAanvullen: [], stroom: [] };
const bestaand = {
  gas: { rijen: [dag('2026-11-29', 5), dag('2026-11-30', 6), dag('2026-12-01', 1)], bron: 'oud.csv' },
  stroom: { rijen: [], bron: null },
};
const nieuw = { ...niets, gas: [dag('2026-12-01', 2), dag('2026-12-02', 3)] };
const vandaag = '2026-12-26';

// Aanvullen: de geschiedenis blijft staan.
{
  const { gas, stroom } = maakImportPlan(bestaand, nieuw, false, vandaag);
  assert.equal(stroom, null);
  assert.deepEqual([gas.nieuw, gas.bijgewerkt, gas.verdwijnt, gas.rijen.length], [1, 1, 0, 4]);
  assert.equal(gas.rijen[2].m3, 2);
  assert.equal(bestaand.gas.rijen.length, 3); // niets gewijzigd
}
// Vervangen: het verlies wordt geteld.
{
  const { gas } = maakImportPlan(bestaand, nieuw, true, vandaag);
  assert.deepEqual([gas.nieuw, gas.verdwijnt, gas.rijen.length], [2, 2, 2]);
}
// Voorbeelddata gaat altijd weg, zonder waarschuwing.
{
  const { gas } = maakImportPlan({ ...bestaand, gas: { ...bestaand.gas, bron: 'Voorbeelddata (x)' } }, nieuw, false, vandaag);
  assert.deepEqual([gas.voorbeeldWeg, gas.verdwijnt, gas.rijen.length], [true, 0, 2]);
}
// Meterstanden overschrijven geen bestaande dag; toekomst valt weg.
{
  const { gas } = maakImportPlan(bestaand, { ...niets, gasAanvullen: [dag('2026-11-30', 99), dag('2026-12-30', 1)] }, false, vandaag);
  assert.deepEqual([gas.overgeslagen, gas.toekomst, gas.rijen[1].m3], [1, 1, 6]);
}
// Alleen lege dagen in een leeg adres: niets om op te slaan, geen fout.
assert.equal(maakImportPlan({ gas: { rijen: [], bron: null }, stroom: { rijen: [], bron: null } }, { ...niets, gas: [dag('2026-12-01', 0)] }, false, vandaag).gas.rijen.length, 0);

// Een dag met alleen stroom krijgt gas erbij; bestaande waarden blijven.
{
  const d = new Map([['2026-12-25', { datum: '2026-12-25', stroom: 13, terug: 0, gas: null }]]);
  vulDagenAan(d, new Map([['2026-12-25', { datum: '2026-12-25', stroom: 99, terug: 9, gas: 4 }]]));
  assert.deepEqual(d.get('2026-12-25'), { datum: '2026-12-25', stroom: 13, terug: 0, gas: 4 });
}
console.log('test_import: ok');
