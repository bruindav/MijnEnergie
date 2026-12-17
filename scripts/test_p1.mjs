// fix-20: test van app/js/p1.js met gesimuleerde P1-metingen (zoals de dongle ze elk kwartier wegschrijft).
// Draaien: node scripts/test_p1.mjs   (geen dongle of Firebase nodig)
import assert from 'node:assert/strict';
import { schoneMetingen, p1NaarDagen, urenVanDag, somVanUren } from '../app/js/p1.js'; // fix-32: somVanUren

const q = (min) => `q${String(Math.floor(min / 60)).padStart(2, '0')}${String(min % 60).padStart(2, '0')}`;

/** Simuleert een dongle: per kwartier vast verbruik, dal (t1) 's nachts, normaal (t2) overdag. */
function simuleer(dagen, { begin = { t1: 1000, t2: 2000, r1: 10, r2: 20, gas: 500 }, laatOver = {} } = {}) {
  const st = { ...begin };
  const docs = [];
  for (const dag of dagen) {
    const kwartieren = {};
    for (let min = 0; min < 24 * 60; min += 15) {
      if (!(laatOver[dag] || []).includes(min)) kwartieren[q(min)] = { ...st };
      const nacht = min < 7 * 60 || min >= 23 * 60;
      if (nacht) st.t1 += 0.05; else st.t2 += 0.1; // 0,2 kWh/uur dal, 0,4 kWh/uur normaal
      if (min >= 12 * 60 && min < 14 * 60) st.r2 += 0.25; // 2 uur teruglevering, 1 kWh per uur
      st.gas += nacht ? 0.025 : 0.05; // 0,1 m³/uur nacht, 0,2 m³/uur dag
    }
    docs.push({ dag, kwartieren });
  }
  return docs;
}

const dicht = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} ≠ ${b}`);

// 1. Drie volledige dagen: de laatste dag heeft geen eindstand en valt weg.
{
  const docs = simuleer(['2027-01-10', '2027-01-11', '2027-01-12']);
  const per = schoneMetingen(docs);
  const r = p1NaarDagen(per);
  assert.deepEqual(r.stroom.map((d) => d.datum), ['2027-01-10', '2027-01-11']);
  const d = r.stroom[0];
  dicht(d.kwh_dal, 8 * 0.2);       // 00-07 en 23-24 = 8 uur dal
  dicht(d.kwh_normaal, 16 * 0.4);  // 07-23
  dicht(d.terug_normaal, 2);
  dicht(d.terug_dal, 0);
  assert.equal(d.geschat, 0);
  const g = r.gas[0];
  dicht(g.m3, 8 * 0.1 + 16 * 0.2);
  dicht(g.m3_dag, 16 * 0.2);
  dicht(g.m3_nacht, 8 * 0.1);
  assert.deepEqual(r.laatste, { dag: '2027-01-12', min: 23 * 60 + 45 });
  assert.equal(r.meldingen.length, 0);
  const uren = urenVanDag(per, '2027-01-10');
  assert.equal(uren.length, 24);
  dicht(uren[3].stroom, 0.2);
  dicht(uren[12].stroom, 0.4);
  dicht(uren[12].terug, 1);
  dicht(uren[20].gas, 0.2);
  dicht(uren.reduce((s, u) => s + u.stroom, 0), d.kwh_dal + d.kwh_normaal);
}

// 2. Gemiste metingen: 00:00 ontbreekt -> eerste stand binnen het uur, dag geschat; uur zonder stand = null.
{
  const docs = simuleer(['2027-02-01', '2027-02-02', '2027-02-03'], { laatOver: { '2027-02-02': [0, 600] } });
  const per = schoneMetingen(docs);
  const r = p1NaarDagen(per);
  const d1 = r.stroom.find((d) => d.datum === '2027-02-01');
  const d2 = r.stroom.find((d) => d.datum === '2027-02-02');
  assert.equal(d1.geschat, 1);
  assert.equal(d2.geschat, 1);
  dicht(d1.kwh_dal + d1.kwh_normaal + d2.kwh_dal + d2.kwh_normaal, 2 * (8 * 0.2 + 16 * 0.4)); // niets kwijt
  const uren = urenVanDag(per, '2027-02-02');
  assert.equal(uren[0].stroom, null);
  assert.equal(uren[9].stroom, null);  // 10:00 ontbreekt
  assert.equal(uren[10].stroom, null);
  dicht(uren[11].stroom, 0.4);
}

// 3. Meterwissel: stand springt terug -> dag overgeslagen met melding.
{
  const docs = simuleer(['2027-03-01', '2027-03-02']);
  const nieuw = simuleer(['2027-03-03', '2027-03-04'], { begin: { t1: 0, t2: 0, r1: 0, r2: 0, gas: 0 } });
  for (const [k, w] of Object.entries(docs[1].kwartieren)) if (k >= 'q1200') docs[1].kwartieren[k] = { t1: 0.1, t2: 0.1, r1: 0, r2: 0, gas: 0.1 };
  const per = schoneMetingen([...docs, ...nieuw]);
  const r = p1NaarDagen(per);
  assert.ok(!r.stroom.some((d) => d.datum === '2027-03-02'));
  assert.ok(r.stroom.some((d) => d.datum === '2027-03-03'));
  assert.ok(r.meldingen.some((m) => m.includes('meterwissel')));
}

// 4. Ongeldige invoer wordt genegeerd (geen fout, geen injectie van vreemde sleutels).
{
  const per = schoneMetingen([
    { dag: '2027-13-01', kwartieren: { q0000: { t1: 1 } } },
    { dag: '2027-04-01', kwartieren: { q0007: { t1: 1 }, q0000: { t1: 'abc', t2: -5, gas: null }, q0015: { t1: 5, t2: 6, gas: 7, x: 9 } } },
    null,
    { dag: '2027-04-02' },
  ]);
  assert.deepEqual([...per.keys()], ['2027-04-01']);
  assert.equal(per.get('2027-04-01').length, 1);
  assert.deepEqual(Object.keys(per.get('2027-04-01')[0].w).sort(), ['gas', 'r1', 'r2', 't1', 't2']);
}

// 5. Zomertijd (31 maart 2027): 02:00-02:45 bestaan niet; daguitkomst klopt nog, uur 1 en 2 leeg.
{
  const docs = simuleer(['2027-03-28', '2027-03-29']);
  const zomer = simuleer(['2027-03-28', '2027-03-29'], { laatOver: { '2027-03-28': [120, 135, 150, 165] } });
  const r = p1NaarDagen(schoneMetingen(zomer));
  assert.equal(r.stroom[0].geschat, 0);
  const uren = urenVanDag(schoneMetingen(zomer), '2027-03-28');
  assert.equal(uren[1].stroom, null);
  assert.equal(uren[2].stroom, null);
  assert.ok(docs.length === 2);
}

console.log('test_p1: alle tests geslaagd');

// fix-32: lopende dag. Metingen tot 10:45: uren 0-9 compleet, uur 10 loopt tot 10:45, daarna niets.
{
  const docs = simuleer(['2027-03-01']);
  for (const k of Object.keys(docs[0].kwartieren)) if (Number(k.slice(1, 3)) * 60 + Number(k.slice(3)) > 645) delete docs[0].kwartieren[k];
  const per = schoneMetingen(docs);
  const uren = urenVanDag(per, '2027-03-01');
  dicht(uren[9].stroom, 0.4);
  assert.equal(uren[9].tot, null);
  dicht(uren[10].stroom, 0.3); // 3 kwartieren van 0,1 kWh
  assert.equal(uren[10].tot, 645);
  assert.equal(uren[11].stroom, null);
  const s = somVanUren(uren);
  dicht(s.stroom, 7 * 0.2 + 2 * 0.4 + 0.4 + 0.3);
  assert.equal(s.uren, 11);
  // Een afgesloten dag heeft geen lopend uur.
  const vol = urenVanDag(schoneMetingen(simuleer(['2027-03-02', '2027-03-03'])), '2027-03-02');
  assert.ok(vol.every((u) => u.tot === null));
}
console.log('fix-32: lopende dag OK');

