// fix-41: test van de vergelijking met een dynamisch contract. Draaien: node scripts/test_contractkeuze.mjs
import assert from 'node:assert/strict';
import { schoneKosten, schoonContract, contractenVan } from '../app/js/kosten.js';
import { schoneKeuze, uitContract, vergelijkPeriodes, vergelijkContract, GEBRUIK } from '../app/js/contractkeuze.js';
import { voegDragers, plusDagen } from '../app/js/overzicht.js';

const bijna = (a, b, m = 1e-6) => assert.ok(Math.abs(a - b) < m, `${a} != ${b}`);
const eb = (jaar) => (jaar >= 2026 ? 0.11 : 0.12);
const rij = (datum, n, d, t = null) => ({ datum, kwh_normaal: n, kwh_dal: d, terug_normaal: t, terug_dal: null });
const keuze = (v) => ({ gebruik: 'overdag', dynVast: 7, ...v });

// Invoer: onzin wordt leeg, en de invoer blijft bewaard bij de kosten van het adres.
assert.equal(schoneKeuze(null), null);
const k = schoneKeuze({ normaal: '0.2', dal: 20, vast: -1, opslag: 'x', dynVast: 7, gebruik: '__proto__', ebJaar: '2026', extra: 1 });
assert.deepEqual(k, { normaal: 0.2, dal: null, vast: null, opslag: null, dynVast: 7, inclEb: false, ebJaar: null, gebruik: 'standaard' });
assert.deepEqual(schoneKosten({ stroomVergelijk: { normaal: 0.2, dynVast: 7 } }).stroomVergelijk.normaal, 0.2);
assert.equal('stroomVergelijk' in schoneKosten({}), false);

// Voorstel uit het contract: excl. btw en per dag wordt incl. btw en per maand; oude standaardinstellingen tellen niet.
const c = schoonContract({ id: 'a', leverancier: 'X', soort: 'vast', van: '2025-04-03', exclBtw: true, vastPer: 'dag', stroomTarief: 0.1, stroomVastrecht: 0.2, inclEb: true });
const v = uitContract([c], '2026-12-30');
bijna(v.normaal, 0.121); bijna(v.vast, (0.2 * 1.21 * 365) / 12, 1e-4); assert.equal(v.inclEb, true); assert.equal(v.ebJaar, 2025);
assert.equal(uitContract(contractenVan(schoneKosten(null), 0.1), '2026-12-30'), null);
assert.equal(uitContract([], '2026-12-30'), null);

// Eén dag met de hand nagerekend, tarief incl. energiebelasting.
{
  const prijs = new Map([['2026-12-01', { gem: 0.1, normaal: 0.12, dal: 0.05 }], ['2026-12-02', { gem: 0.1, normaal: 0.1, dal: 0.1 }]]);
  const dagen = voegDragers([rij('2026-12-01', 6, 4), rij('2026-12-03', 5, 5), rij('2026-12-30', 5, 5)], []);
  const p = { stroom: prijs, eb, opslag: 0.02, vandaag: '2026-12-30', keuze: keuze({ gebruik: 'standaard', normaal: 0.31, dal: 0.29, vast: 9, inclEb: true, ebJaar: 2026 }) };
  const r = vergelijkContract(dagen, { van: '2026-12-01', tot: '2026-12-31' }, p);
  assert.equal(r.dagen, 1); assert.equal(r.dagenVerbruik, 2); // vandaag telt niet, 3 december heeft geen prijs
  bijna(r.markt, (6 * 0.12 * GEBRUIK.standaard.normaal + 4 * 0.05 * GEBRUIK.standaard.dal) * 1.21);
  bijna(r.dynamisch, r.markt + 0.2 + 1.1 + (7 * 12) / 365);
  bijna(r.contract, 6 * 0.2 + 4 * 0.18 + 1.1 + (9 * 12) / 365);
  bijna(r.verschil, r.contract - r.dynamisch); bijna(r.perJaar, r.verschil * 365);
  // Zonder dal-tarief geldt het normale tarief; op het omslagpunt zijn beide even duur.
  const enkel = vergelijkContract(dagen, { van: '2026-12-01', tot: '2026-12-31' }, { ...p, keuze: keuze({ normaal: r.omslag, vast: 9, gebruik: 'standaard' }) });
  bijna(enkel.verschil, 0);
  // Zonder tarief: wel dynamisch en omslagpunt, geen verschil.
  const leeg = vergelijkContract(dagen, { van: '2026-12-01', tot: '2026-12-31' }, { ...p, keuze: keuze({ normaal: null, vast: null }) });
  assert.equal(leeg.contract, null); assert.equal(leeg.perJaar, null); bijna(leeg.omslag, (leeg.markt + leeg.opslag) / 10);
  // Teruglevering wordt verrekend.
  const zon = vergelijkContract(voegDragers([rij('2026-12-02', 5, 5, 4)], []), { van: '2026-12-01', tot: '2026-12-31' }, { ...p, keuze: keuze({ normaal: 0.2, vast: 0 }) });
  assert.equal(zon.kwh, 6); bijna(zon.contract, 6 * 0.2 + 6 * 0.11);
}
// Periodes: twaalf maanden tot de laatste dag met prijs, en de jaren van nieuw naar oud.
{
  const rijen = []; const prijs = new Map();
  for (let d = '2025-06-01'; d <= '2026-12-30'; d = plusDagen(d, 1)) { rijen.push(rij(d, 1, 1)); if (d < '2026-12-30') prijs.set(d, { gem: 0.1, normaal: 0.1, dal: 0.1 }); }
  const dagen = voegDragers(rijen, []);
  const ps = vergelijkPeriodes(dagen, prijs, '2026-12-30');
  assert.deepEqual(ps.map((x) => x.sleutel), ['laatste12', '2026', '2025']);
  const r = vergelijkContract(dagen, ps[0], { stroom: prijs, eb, opslag: 0, vandaag: '2026-12-30', keuze: keuze({ normaal: 0.2 }) });
  assert.equal(r.dagen, 365); bijna(r.dynVast, 84);
  bijna(r.maanden.reduce((a, m) => a + m.dynamisch, 0), r.dynamisch);
  assert.deepEqual(vergelijkPeriodes(new Map(), prijs, '2026-12-30'), []);
}
console.log('test_contractkeuze: alle tests geslaagd');
