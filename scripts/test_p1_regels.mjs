// fix-20: test van de Firestore-regels voor de P1-dongle tegen de Firestore-emulator.
// Stuurt precies het verzoek dat de dongle (esphome/mijnenergie-p1.yaml) elk kwartier stuurt.
// Draaien (Java nodig):
//   npx firebase-tools emulators:exec --only firestore --project demo-p1 "node scripts/test_p1_regels.mjs"
// met een firebase.json die naar een kopie van firebase/firestore.rules wijst waarin EIGENAAR_UID = test-uid
// en P1_SLEUTEL = test-sleutel-1234567890 (zie docs/p1-meter.md, "Testen zonder dongle").
import assert from 'node:assert/strict';

const HOST = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
const BASIS = `http://${HOST}/v1/projects/demo-p1/databases/(default)/documents`;
const UID = 'test-uid';
const SLEUTEL = 'test-sleutel-1234567890';

/** Zelfde vorm als de json-lambda in de ESPHome-config. */
function lichaam(sleutel, kwartier, w) {
  const velden = {};
  for (const [k, v] of Object.entries(w)) velden[k] = { doubleValue: v };
  return {
    fields: {
      sleutel: { stringValue: sleutel },
      kwartieren: { mapValue: { fields: { [kwartier]: { mapValue: { fields: velden } } } } },
    },
  };
}

async function dongle({ uid = UID, dag = '2027-01-10', kwartier = 'q0915', sleutel = SLEUTEL, w = { t1: 1000.123, t2: 2000.5, r1: 1, r2: 2, gas: 500.25 }, extra = null } = {}) {
  const url = `${BASIS}/gebruikers/${uid}/p1/${dag}?updateMask.fieldPaths=sleutel&updateMask.fieldPaths=kwartieren.${kwartier}${extra ? `&updateMask.fieldPaths=${extra}` : ''}`;
  const body = lichaam(sleutel, kwartier, w);
  if (extra) body.fields[extra] = { stringValue: 'x' };
  const r = await fetch(url, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return r.status;
}

// Niet-ondertekend token zoals de emulator accepteert, voor de eigenaar of een ander account.
const token = (uid) => {
  const b = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const nu = Math.floor(Date.now() / 1000);
  return `${b({ alg: 'none', typ: 'JWT' })}.${b({ sub: uid, user_id: uid, iat: nu, exp: nu + 3600, aud: 'demo-p1', iss: 'https://securetoken.google.com/demo-p1', firebase: { sign_in_provider: 'google.com' } })}.`;
};
const lees = (pad, uid) => fetch(`${BASIS}/${pad}`, uid ? { headers: { Authorization: `Bearer ${token(uid)}` } } : {});

// 1. Dongle met juiste sleutel: twee kwartieren na elkaar komen in hetzelfde dagdocument.
assert.equal(await dongle(), 200);
assert.equal(await dongle({ kwartier: 'q0930', w: { t1: 1000.2, t2: 2000.6, r1: 1, r2: 2, gas: 500.3 } }), 200);
// 2. Verkeerde sleutel, ander uid, rare dag of extra veld: geweigerd.
assert.equal(await dongle({ sleutel: 'fout' }), 403);
assert.equal(await dongle({ uid: 'iemand-anders' }), 403);
assert.equal(await dongle({ dag: 'hallo' }), 403);
assert.equal(await dongle({ extra: 'stiekem' }), 403);
// 3. Lezen: dongle (geen login) en ander account niet, eigenaar wel; beide kwartieren staan erin.
assert.equal((await lees(`gebruikers/${UID}/p1/2027-01-10`)).status, 403);
assert.equal((await lees(`gebruikers/${UID}/p1/2027-01-10`, 'iemand-anders')).status, 403);
const r = await lees(`gebruikers/${UID}/p1/2027-01-10`, UID);
assert.equal(r.status, 200);
const doc = await r.json();
assert.deepEqual(Object.keys(doc.fields.kwartieren.mapValue.fields).sort(), ['q0915', 'q0930']);
assert.equal(doc.fields.kwartieren.mapValue.fields.q0915.mapValue.fields.t1.doubleValue, 1000.123);
// 4. De dongle mag niets wissen en niet buiten p1 schrijven.
assert.equal((await fetch(`${BASIS}/gebruikers/${UID}/p1/2027-01-10`, { method: 'DELETE' })).status, 403);
const elders = await fetch(`${BASIS}/gebruikers/${UID}/gas_dagen/2027?updateMask.fieldPaths=sleutel`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: { sleutel: { stringValue: SLEUTEL } } }) });
assert.equal(elders.status, 403);

console.log('test_p1_regels: alle tests geslaagd');
