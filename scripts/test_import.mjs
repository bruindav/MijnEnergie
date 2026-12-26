// fix-38: ook maandOpbouw.
// fix-37: ook p1Overlap, metP1Keuze, vandaag weglaten en dubbele regels.
// fix-36: test van importplan.js en vulDagenAan. Draaien: node scripts/test_import.mjs   (verzonnen gegevens)
import assert from 'node:assert/strict';
import { maakImportPlan, p1Overlap, metP1Keuze, maandOpbouw } from '../app/js/importplan.js';
import { leesTabel } from '../app/js/import.js';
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
// fix-37: bestand en P1-meter hebben dezelfde dag: nooit optellen, de keuze bepaalt welke waarde blijft.
{
  const p1 = { gas: [dag('2026-12-01', 1), dag('2026-12-09', 7)], stroom: [] };
  assert.deepEqual(p1Overlap(nieuw, p1), { gas: { dagen: 1, van: '2026-12-01', tot: '2026-12-01', bestand: 2, p1: 1 }, stroom: null });
  const m3 = (keuze) => maakImportPlan(bestaand, metP1Keuze(nieuw, p1, keuze), false, vandaag).gas.rijen.map((r) => r.m3);
  assert.deepEqual(m3('bestand'), [5, 6, 2, 3]);
  assert.deepEqual(m3('p1'), [5, 6, 1, 3]);
}
// fix-37: vandaag is nog niet voorbij en wordt niet opgeslagen.
assert.equal(maakImportPlan(bestaand, nieuw, false, '2026-12-02').gas.rijen.at(-1).datum, '2026-12-01');
// fix-37: dubbele regels tellen één keer, behalve het echte extra uur bij de wintertijd.
{
  const kop = ['Periode', 'Verbruik (m³)'];
  const d = leesTabel([kop, ['01-12-2026 08:00', '0,5'], ['01-12-2026 08:00', '0,5'], ['01-12-2026 09:00', '0,5']]).dagen;
  assert.equal(d[0].m3, 1);
  const w = leesTabel([kop, ['25-10-2026 02:00', '0,5'], ['25-10-2026 02:00', '0,5']]).dagen;
  assert.equal(w[0].m3, 1);
}
// fix-38: maandtotaal = dagen uit het bestand + overige dagen van die maand.
{
  const rijen = [dag('2026-11-30', 6), dag('2026-12-01', 2), dag('2026-12-02', 3), dag('2026-12-03', 40)];
  assert.deepEqual(maandOpbouw('gas', rijen, nieuw.gas), { maand: '2026-12', totaal: 45, uitBestand: 5, dagenBestand: 2, anders: [{ datum: '2026-12-03', verbruik: 40 }] });
  assert.equal(maandOpbouw('gas', rijen, []), null);
}
console.log('test_import: ok');
