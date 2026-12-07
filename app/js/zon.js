// fix-18: tabblad Simulatie, onderdeel Zonnepanelen: opwek per uur naast het eigen stroomverbruik per uur.
// Rekent per uur: direct zelf gebruikt = min(verbruik, opwek), de rest gaat terug het net op.
// Verbruik per uur: het dagverbruik (normaal- en dalregister) verdeeld met een uurprofiel.
// Opwek per uur: instraling op het paneelvlak van die dag (Open-Meteo, werkelijk weer) of een gemiddeld jaar.
// Zie docs/rekenregels.md, "Simulatie: zonnepanelen".
import { stroomPrijsPerKwh } from './kosten.js';

export const RICHTINGEN = {
  zuid: { label: 'Zuid', azimuts: [0] },
  zuidoost: { label: 'Zuidoost', azimuts: [-45] },
  zuidwest: { label: 'Zuidwest', azimuts: [45] },
  oost: { label: 'Oost', azimuts: [-90] },
  west: { label: 'West', azimuts: [90] },
  oostwest: { label: 'Oost-west (half om half)', azimuts: [-90, 90] },
};

// Uurprofielen (aandeel van het dagverbruik per klokuur 0-23); worden genormaliseerd.
// "standaard" benadert het NEDU-profiel E1 voor huishoudens: laag 's nachts, ochtendbult, piek 17-21 uur.
export const PROFIELEN = {
  standaard: { label: 'Gemiddeld gezin', uren: [28, 24, 22, 21, 21, 23, 30, 40, 44, 42, 41, 41, 42, 41, 40, 42, 48, 60, 68, 66, 62, 57, 50, 38] },
  overdag: { label: 'Veel overdag thuis', uren: [26, 22, 21, 20, 20, 22, 28, 38, 46, 50, 52, 53, 54, 52, 50, 48, 50, 56, 60, 56, 50, 45, 40, 32] },
  avond: { label: "Vooral 's avonds", uren: [30, 25, 22, 21, 21, 22, 28, 36, 34, 30, 28, 28, 28, 28, 28, 32, 45, 68, 80, 80, 75, 68, 58, 45] },
};

// Gemiddelde opbrengst in Midden-Nederland per maand (kWh per kWp), zuid, 35°, inclusief 14% systeemverlies.
// Afgerond naar het langjarig gemiddelde van PVGIS/KNMI voor De Bilt (ongeveer 960 kWh per kWp per jaar).
export const GEMIDDELD_KWH_PER_KWP = [24, 42, 76, 114, 134, 133, 134, 117, 86, 57, 28, 18];
const REF_VERLIES = 14;

export const STANDAARD_ZON = {
  aantal: 10, // panelen
  wp: 430, // wattpiek per paneel
  richting: 'zuid',
  helling: 35, // graden (0 = plat)
  verlies: 14, // % systeemverlies: omvormer, kabels, vuil, temperatuur
  degradatie: 0.4, // % minder opbrengst per jaar
  levensduur: 25, // jaar
  investering: 4500, // € incl. installatie (0% btw op zonnepanelen bij woningen)
  onderhoud: 0, // € per jaar (bijv. reservering voor een nieuwe omvormer)
  vergoeding: 0.06, // € terugleververgoeding per kWh vanaf 2027
  terugkosten: 0.05, // € terugleverkosten per kWh
  stroomPrijs: null, // eigen € per kWh incl. alles; null = uit het contract
  profiel: 'standaard',
  weer: 'echt', // 'echt' (Open-Meteo) of 'gemiddeld'
};

const GRENZEN = {
  aantal: [1, 200], wp: [50, 1000], helling: [0, 90], verlies: [0, 50], degradatie: [0, 3], levensduur: [5, 40],
  investering: [0, 200000], onderhoud: [0, 5000], vergoeding: [0, 1], terugkosten: [0, 1], stroomPrijs: [0, 5],
};

export function schoneZon(s) {
  const uit = { ...STANDAARD_ZON };
  if (!s || typeof s !== 'object') return uit;
  for (const [veld, [min, max]] of Object.entries(GRENZEN)) {
    const n = Number(s[veld]);
    if (s[veld] !== null && s[veld] !== undefined && s[veld] !== '' && Number.isFinite(n) && n >= min && n <= max) uit[veld] = n;
  }
  if (Object.hasOwn(s, 'stroomPrijs') && (s.stroomPrijs === null || s.stroomPrijs === '')) uit.stroomPrijs = null;
  uit.aantal = Math.round(uit.aantal);
  if (Object.hasOwn(RICHTINGEN, s.richting)) uit.richting = s.richting;
  if (Object.hasOwn(PROFIELEN, s.profiel)) uit.profiel = s.profiel;
  uit.weer = s.weer === 'gemiddeld' ? 'gemiddeld' : 'echt';
  return uit;
}

export const kwp = (z) => (z.aantal * z.wp) / 1000;

// ---------- varianten vergelijken ----------
export const VARIANT_VELDEN = ['aantal', 'wp', 'richting', 'helling', 'verlies', 'investering', 'onderhoud'];
export const MAX_VARIANTEN = 8;
export function schoneVariant(v) {
  if (!v || typeof v !== 'object') return null;
  const naam = String(v.naam ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 40);
  if (!naam) return null;
  const s = schoneZon(v);
  return { naam, ...Object.fromEntries(VARIANT_VELDEN.map((k) => [k, s[k]])) };
}
export const schoneVarianten = (l) => (Array.isArray(l) ? l.slice(0, MAX_VARIANTEN).map(schoneVariant).filter(Boolean) : []);

// ---------- zonnestand en een gemiddeld jaar ----------
const RAD = Math.PI / 180;
const dagVanJaar = (datum) => {
  const d = Date.parse(`${datum}T00:00:00Z`);
  return Math.round((d - Date.UTC(Number(datum.slice(0, 4)), 0, 1)) / 86400000) + 1;
};
const laatsteZondag = (jaar, maand) => { // maand 0-11
  const d = new Date(Date.UTC(jaar, maand + 1, 0));
  return d.getUTCDate() - d.getUTCDay();
};
/** Zomertijd in Nederland (van de laatste zondag van maart t/m de zaterdag vóór de laatste zondag van oktober). */
export function zomertijd(datum) {
  const j = Number(datum.slice(0, 4)); const m = Number(datum.slice(5, 7)) - 1; const d = Number(datum.slice(8, 10));
  if (m < 2 || m > 9) return false;
  if (m > 2 && m < 9) return true;
  if (m === 2) return d >= laatsteZondag(j, 2);
  return d < laatsteZondag(j, 9);
}

/**
 * Relatieve instraling op een paneelvlak per klokuur (0-23) voor een datum, bij een gemiddelde Nederlandse lucht.
 * Heldere-hemelinstraling (Haurwitz), gesplitst in ongeveer 45% direct en 55% diffuus licht.
 */
function vlakProfiel(datum, lat, lon, helling, azimut) {
  const n = dagVanJaar(datum);
  const decl = 23.45 * Math.sin(RAD * (360 / 365) * (284 + n)) * RAD;
  const B = RAD * (360 / 364) * (n - 81);
  const eot = 9.87 * Math.sin(2 * B) - 7.53 * Math.cos(B) - 1.5 * Math.sin(B); // minuten
  const tz = zomertijd(datum) ? 2 : 1;
  const phi = lat * RAD; const beta = helling * RAD; const gamma = azimut * RAD;
  const uren = new Array(24).fill(0);
  const stappen = 6; // per 10 minuten
  for (let h = 0; h < 24; h++) {
    for (let s = 0; s < stappen; s++) {
      const klok = h + (s + 0.5) / stappen;
      const zon = klok - tz + lon / 15 + eot / 60;
      const omega = 15 * (zon - 12) * RAD;
      const sinE = Math.sin(phi) * Math.sin(decl) + Math.cos(phi) * Math.cos(decl) * Math.cos(omega);
      if (sinE <= 0.01) continue;
      const e = Math.asin(sinE);
      const az = Math.atan2(Math.sin(omega), Math.cos(omega) * Math.sin(phi) - Math.tan(decl) * Math.cos(phi));
      const ghi = 1098 * sinE * Math.exp(-0.057 / sinE);
      const dhi = 0.55 * ghi; const dni = (0.45 * ghi) / sinE;
      const cosI = Math.sin(e) * Math.cos(beta) + Math.cos(e) * Math.sin(beta) * Math.cos(az - gamma);
      uren[h] += (dni * Math.max(0, cosI) + dhi * (1 + Math.cos(beta)) / 2 + ghi * 0.2 * (1 - Math.cos(beta)) / 2) / stappen;
    }
  }
  return uren;
}

const dagenInMaand = (sleutel) => new Date(Date.UTC(Number(sleutel.slice(0, 4)), Number(sleutel.slice(5, 7)), 0)).getUTCDate();

/** Opwek in kWh per klokuur voor één azimut, gemiddeld jaar. */
function gemiddeldeDag(datum, z, azimut, loc) {
  const ref = vlakProfiel(datum, loc.lat, loc.lon, 35, 0);
  const vlak = vlakProfiel(datum, loc.lat, loc.lon, z.helling, azimut);
  const somRef = ref.reduce((a, b) => a + b, 0);
  if (somRef <= 0) return vlak.map(() => 0);
  const dagRef = GEMIDDELD_KWH_PER_KWP[Number(datum.slice(5, 7)) - 1] / dagenInMaand(datum) / (1 - REF_VERLIES / 100);
  return vlak.map((v) => (dagRef * v) / somRef); // kWh per kWp, zonder systeemverlies
}

// ---------- instraling ophalen (Open-Meteo, werkelijk weer) ----------
const API = 'https://archive-api.open-meteo.com/v1/archive';
const cache = new Map();

/**
 * Instraling op het paneelvlak (W/m², gemiddelde van het voorgaande uur) per datum en klokuur.
 * Alleen coördinaten (afgerond op 0,01°), de periode, hellingshoek en richting gaan naar Open-Meteo.
 * Geeft Map datum -> [24] (W/m² over het uur dat op dat klokuur begint).
 */
export async function haalInstraling(loc, van, tot, helling, azimut) {
  const sleutel = [loc.lat, loc.lon, van, tot, helling, azimut].join('|');
  if (cache.has(sleutel)) return cache.get(sleutel);
  const url = new URL(API);
  url.search = new URLSearchParams({
    latitude: String(loc.lat), longitude: String(loc.lon), start_date: van, end_date: tot,
    hourly: 'global_tilted_irradiance', tilt: String(helling), azimuth: String(azimut), timezone: 'Europe/Amsterdam',
  }).toString();
  const belofte = (async () => {
    const antwoord = await fetch(url, { referrerPolicy: 'no-referrer', credentials: 'omit' });
    if (!antwoord.ok) {
      let reden = '';
      try { reden = String((await antwoord.json()).reason || '').slice(0, 120); } catch { /* geen JSON */ }
      throw new Error(`Open-Meteo gaf status ${antwoord.status}${reden ? `: ${reden}` : ''}`);
    }
    const json = await antwoord.json();
    const tijd = json?.hourly?.time || []; const w = json?.hourly?.global_tilted_irradiance || [];
    const uit = new Map();
    tijd.forEach((t, i) => {
      if (typeof t !== 'string' || !Number.isFinite(w[i]) || w[i] < 0 || w[i] > 1500) return;
      // De waarde op tijdstip T is het gemiddelde over T-1 uur tot T: dat hoort bij het klokuur dat om T-1 begint.
      let datum = t.slice(0, 10); let uur = Number(t.slice(11, 13)) - 1;
      if (uur < 0) { const d = new Date(`${datum}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - 1); datum = d.toISOString().slice(0, 10); uur = 23; }
      if (!uit.has(datum)) uit.set(datum, new Array(24).fill(null));
      const rij = uit.get(datum);
      rij[uur] = (rij[uur] ?? 0) + w[i]; // de dubbele klokuur bij de overgang naar wintertijd telt op
    });
    for (const [d, rij] of uit) if (rij.filter((v) => v === null).length > 2) uit.delete(d); else uit.set(d, rij.map((v) => v ?? 0));
    return uit;
  })();
  cache.set(sleutel, belofte);
  belofte.catch(() => cache.delete(sleutel));
  return belofte;
}

// ---------- verbruik per uur ----------
const isWeekend = (datum) => { const d = new Date(`${datum}T12:00:00Z`).getUTCDay(); return d === 0 || d === 6; };
const DAL_UUR = (h) => h >= 23 || h < 7;

/** Verdeelt het dagverbruik over 24 klokuren: normaal over de normaaluren, dal over de daluren (weekend = dal). */
export function verbruikPerUur(rij, profiel) {
  const w = PROFIELEN[profiel]?.uren || PROFIELEN.standaard.uren;
  const n = rij.kwh_normaal; const d = rij.kwh_dal;
  const weekend = isWeekend(rij.datum);
  const isDal = (h) => weekend || DAL_UUR(h);
  const verdeel = (totaal, mag) => {
    const s = w.reduce((a, v, h) => a + (mag(h) ? v : 0), 0);
    return w.map((v, h) => (mag(h) && s > 0 ? (totaal * v) / s : 0));
  };
  if (n === null || n === undefined || d === null || d === undefined || (weekend && n > 0)) {
    return verdeel((n ?? 0) + (d ?? 0), () => true);
  }
  const a = verdeel(n, (h) => !isDal(h)); const b = verdeel(d, isDal);
  return a.map((v, h) => v + b[h]);
}

// ---------- referentieperiode ----------
const plusDagen = (datum, k) => { const d = new Date(`${datum}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + k); return d.toISOString().slice(0, 10); };
export function zonPeriodes(stroom) {
  if (!stroom.length) return [];
  const laatste = stroom[stroom.length - 1].datum;
  const uit = [{ sleutel: 'laatste12', label: 'Laatste 12 maanden', van: plusDagen(laatste, -364), tot: laatste }];
  for (const jaar of [...new Set(stroom.map((d) => d.datum.slice(0, 4)))].reverse()) {
    uit.push({ sleutel: jaar, label: jaar, van: `${jaar}-01-01`, tot: `${jaar}-12-31` });
  }
  return uit;
}
export const stroomInPeriode = (stroom, p) => stroom.filter((r) => r.datum >= p.van && r.datum <= p.tot && ((r.kwh_normaal ?? 0) + (r.kwh_dal ?? 0)) >= 0);

export const SEIZOENEN = [
  { sleutel: 'winter', label: 'Winter', maanden: [12, 1, 2] },
  { sleutel: 'lente', label: 'Lente', maanden: [3, 4, 5] },
  { sleutel: 'zomer', label: 'Zomer', maanden: [6, 7, 8] },
  { sleutel: 'herfst', label: 'Herfst', maanden: [9, 10, 11] },
];

/**
 * Simuleert zonnepanelen over de stroomdagen van een periode.
 * instraling: Map azimut -> (Map datum -> [24] W/m²) of null (gemiddeld jaar).
 * t/kostInst: tarieven en contracten zoals in kosten.js (voor de stroomprijs per dag).
 */
export function simuleerZon(dagen, z, { instraling = null, loc, t, kostInst }) {
  const richting = RICHTINGEN[z.richting];
  const deel = 1 / richting.azimuts.length;
  const p = kwp(z);
  const factor = p * (1 - z.verlies / 100);
  const maanden = new Map();
  const seizoen = new Map(SEIZOENEN.map((s) => [s.sleutel, { dagen: 0, verbruik: new Array(24).fill(0), opwek: new Array(24).fill(0), eigen: new Array(24).fill(0) }]));
  let gemiddeldGebruikt = 0; let zonderContract = 0; let bestaandeTerug = 0;
  for (const r of dagen) {
    const verbruik = verbruikPerUur(r, z.profiel);
    const opwek = new Array(24).fill(0);
    for (const az of richting.azimuts) {
      const echt = instraling?.get(az)?.get(r.datum);
      let uren;
      if (echt) uren = echt.map((w) => (w / 1000) * factor * deel);
      else { uren = gemiddeldeDag(r.datum, z, az, loc).map((v) => v * factor * deel); if (instraling) gemiddeldGebruikt += deel; }
      uren.forEach((v, h) => { opwek[h] += v; });
    }
    const prijs = z.stroomPrijs !== null ? { prijs: z.stroomPrijs, metContract: true } : stroomPrijsPerKwh(t, kostInst, r.datum);
    if (!prijs.metContract) zonderContract++;
    bestaandeTerug += (r.terug_normaal ?? 0) + (r.terug_dal ?? 0);
    const sl = r.datum.slice(0, 7);
    if (!maanden.has(sl)) maanden.set(sl, { maand: sl, sleutel: sl, dagen: 0, verbruik: 0, opwek: 0, eigen: 0, terug: 0, net: 0, eigenEuro: 0, terugWaarde: 0 });
    const m = maanden.get(sl); m.dagen++;
    const mnd = Number(r.datum.slice(5, 7));
    const s = seizoen.get(SEIZOENEN.find((x) => x.maanden.includes(mnd)).sleutel); s.dagen++;
    for (let h = 0; h < 24; h++) {
      const eigen = Math.min(verbruik[h], opwek[h]);
      m.verbruik += verbruik[h]; m.opwek += opwek[h]; m.eigen += eigen;
      m.terug += opwek[h] - eigen; m.net += verbruik[h] - eigen;
      m.eigenEuro += eigen * prijs.prijs; m.terugWaarde += (opwek[h] - eigen) * prijs.prijs;
      s.verbruik[h] += verbruik[h]; s.opwek[h] += opwek[h]; s.eigen[h] += eigen;
    }
  }
  const marge = z.vergoeding - z.terugkosten;
  const rijen = [...maanden.values()].sort((a, b) => a.maand.localeCompare(b.maand)).map((m) => ({
    ...m, volledig: m.dagen >= dagenInMaand(m.maand) - 1,
    besparing: m.eigenEuro + m.terug * marge, // vanaf 2027, zonder saldering
  }));
  // Per jaar: per kalendermaand (jan-dec) opgeschaald naar een volle maand; ontbreken maanden, dan naar 12 maanden.
  // Zo telt een gat in de data (bijv. een meterwissel in de zomer) niet als een maand zonder verbruik.
  const jaar = { verbruik: 0, opwek: 0, eigen: 0, terug: 0, net: 0, eigenEuro: 0, terugWaarde: 0 };
  const perMnd = new Map();
  for (const m of rijen) {
    const mm = m.maand.slice(5, 7);
    if (!perMnd.has(mm)) perMnd.set(mm, { dagen: 0, vol: dagenInMaand(m.maand), ...Object.fromEntries(Object.keys(jaar).map((k) => [k, 0])) });
    const x = perMnd.get(mm); x.dagen += m.dagen;
    for (const k of Object.keys(jaar)) x[k] += m[k];
  }
  for (const x of perMnd.values()) for (const k of Object.keys(jaar)) jaar[k] += (x[k] * x.vol) / x.dagen;
  const maandenTeller = perMnd.size;
  if (maandenTeller) for (const k of Object.keys(jaar)) jaar[k] *= 12 / maandenTeller;
  const gemPrijs = (jaar.eigen + jaar.terug) > 0 ? (jaar.eigenEuro + jaar.terugWaarde) / (jaar.eigen + jaar.terug) : 0;
  const besparing = jaar.eigenEuro + jaar.terug * marge; // vanaf 2027
  // Met saldering (t/m 2026): teruglevering tot de hoeveelheid die je zelf van het net haalt telt tegen de volle prijs,
  // de rest tegen de terugleververgoeding. Terugleverkosten gelden in beide gevallen.
  const gesaldeerd = Math.min(jaar.terug, jaar.net);
  const metSaldering = jaar.eigenEuro + (jaar.terug > 0 ? jaar.terugWaarde * (gesaldeerd / jaar.terug) : 0)
    + (jaar.terug - gesaldeerd) * z.vergoeding - jaar.terug * z.terugkosten;
  const seizoenen = SEIZOENEN.map((s) => {
    const x = seizoen.get(s.sleutel);
    const gem = (a) => a.map((v) => (x.dagen ? v / x.dagen : 0));
    const verbruik = gem(x.verbruik); const opwek = gem(x.opwek); const eigen = gem(x.eigen);
    return {
      ...s, dagen: x.dagen,
      uren: verbruik.map((v, h) => ({ sleutel: h, uur: h, verbruik: v, opwek: opwek[h], eigen: eigen[h], net: v - eigen[h], terug: opwek[h] - eigen[h] })),
    };
  });
  const netto = z.investering;
  const lijn = terugverdienPunten(netto, besparing, z);
  return {
    rijen, jaar, seizoenen, kwp: p, besparing, metSaldering, gemPrijs, netto,
    dagen: dagen.length, maandenTeller,
    eigenPct: jaar.opwek > 0 ? (100 * jaar.eigen) / jaar.opwek : 0,
    zelfPct: jaar.verbruik > 0 ? (100 * jaar.eigen) / jaar.verbruik : 0,
    specifiek: p > 0 ? jaar.opwek / p : 0,
    gemiddeldeDagen: Math.round(gemiddeldGebruikt), zonderContract, bestaandeTerug,
    terugverdientijd: lijn.tijd, levensduurSaldo: lijn.punten[lijn.punten.length - 1]?.saldo ?? 0, punten: lijn.punten,
  };
}

/** Cumulatief saldo per jaar, met degradatie van de panelen. Terugverdientijd geïnterpoleerd binnen het jaar. */
export function terugverdienPunten(netto, besparing, z, horizon = z.levensduur) {
  const punten = [{ jaar: 0, saldo: -netto }];
  let saldo = -netto; let tijd = netto <= 0 ? 0 : null;
  for (let j = 1; j <= horizon; j++) {
    const opbrengst = besparing * (1 - z.degradatie / 100) ** (j - 1) - z.onderhoud;
    const vorig = saldo; saldo += opbrengst;
    if (tijd === null && saldo >= 0 && opbrengst > 0) tijd = j - 1 + (-vorig / opbrengst);
    punten.push({ jaar: j, saldo });
  }
  return { punten, tijd };
}
