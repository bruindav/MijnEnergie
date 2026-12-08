// fix-18: tabblad Simulatie, onderdeel Zonnepanelen: opwek per uur naast het eigen stroomverbruik per uur.
// Rekent per uur: direct zelf gebruikt = min(verbruik, opwek), de rest gaat terug het net op.
// Verbruik per uur: het dagverbruik (normaal- en dalregister) verdeeld met een uurprofiel.
// Opwek per uur: instraling op het paneelvlak van die dag (Open-Meteo, werkelijk weer) of een gemiddeld jaar.
// Zie docs/rekenregels.md, "Simulatie: zonnepanelen".
// fix-22: thuisbatterij(en): laden met overschot, ontladen bij tekort, per uur met laadtoestand die doorloopt over de dagen.
// fix-21: paneeltype (rendement, low-light bij 200 W/m², temperatuurcoëfficiënt, prijs per Wp) en omvormertype
// (string, optimizers, micro; deellastrendement, vermogen, schaduw) per uur doorgerekend; vervanging omvormer in het terugverdienen.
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

// Gemiddelde opbrengst in Midden-Nederland per maand (kWh per kWp), zuid, 35°, inclusief alle verliezen.
// Afgerond naar het langjarig gemiddelde van PVGIS/KNMI voor De Bilt (ongeveer 960 kWh per kWp per jaar).
export const GEMIDDELD_KWH_PER_KWP = [24, 42, 76, 114, 134, 133, 134, 117, 86, 57, 28, 18];
// fix-21: het model past zelf de verliezen toe (low-light, temperatuur, schaduw, overig, omvormer). REF_FACTOR rekent de
// 960 kWh/kWp terug naar instraling zonder verliezen, zo gekalibreerd dat een gangbaar TOPCon-paneel met string-omvormer,
// zonder schaduw en met 5% overig verlies weer op ongeveer 960 kWh/kWp uitkomt.
const REF_FACTOR = 0.882;
// fix-21: gemiddelde luchttemperatuur De Bilt per maand (KNMI 1991-2020, afgerond) en het verschil dag/nacht (halve slingering).
const GEM_TEMP = [3.6, 3.9, 6.5, 9.8, 13.4, 16.2, 18.4, 18.0, 15.0, 11.1, 7.0, 4.2];
const TEMP_SLINGER = [2.5, 3, 4, 5, 5.5, 5.5, 5.5, 5.5, 4.5, 3.5, 2.5, 2];
// fix-21: celtemperatuur = luchttemperatuur + K × instraling (°C per W/m²); ongeveer een paneel op een schuin dak (NOCT 45-46 °C).
const CEL_K = 0.032;

// ---------- fix-21: paneel- en omvormertypes ----------
// Indicaties december 2026, afgerond, uit datasheets van de fabrikanten en Nederlandse prijsvergelijkers.
// Low-light = hoeveel procent het rendement lager is bij 200 W/m² dan bij 1000 W/m² (STC). Fabrikanten geven dat zelden;
// waar het ontbreekt is het geschat naar techniek (PERC 4-5%, TOPCon 3-4%, back contact 2,5-3%, HJT 2%).
// Prijs per Wp: alleen het paneel (hardware), incl. btw-vrij tarief voor woningen; installatie staat apart.
export const PANELEN = {
  topcon: { label: 'Gangbaar paneel (n-type TOPCon)', wp: 440, rendement: 22.5, lowlight: 3.5, tempco: -0.3, degradatie: 0.4, prijsWp: 0.5 },
  jinko: { label: 'Jinko Tiger Neo (TOPCon)', wp: 445, rendement: 22.8, lowlight: 3.5, tempco: -0.29, degradatie: 0.4, prijsWp: 0.55 },
  ja: { label: 'JA Solar DeepBlue 4.0 (TOPCon)', wp: 440, rendement: 22.5, lowlight: 3.5, tempco: -0.29, degradatie: 0.4, prijsWp: 0.55 },
  longi: { label: 'LONGi Hi-MO 6 / X6 (back contact)', wp: 450, rendement: 22.8, lowlight: 3, tempco: -0.29, degradatie: 0.4, prijsWp: 0.6 },
  aiko: { label: 'Aiko Neostar (ABC, back contact)', wp: 460, rendement: 23.6, lowlight: 2.5, tempco: -0.26, degradatie: 0.35, prijsWp: 0.65 },
  rec: { label: 'REC Alpha Pure-R (HJT)', wp: 430, rendement: 22.3, lowlight: 2, tempco: -0.24, degradatie: 0.25, prijsWp: 0.8 },
  maxeon: { label: 'Maxeon 7 (IBC, voorheen SunPower)', wp: 440, rendement: 23, lowlight: 2.5, tempco: -0.27, degradatie: 0.25, prijsWp: 0.85 },
  perc: { label: 'Ouder of budget PERC-paneel', wp: 410, rendement: 21, lowlight: 4.5, tempco: -0.35, degradatie: 0.55, prijsWp: 0.4 },
};
export const PANEEL_VELDEN = ['wp', 'rendement', 'lowlight', 'tempco', 'degradatie', 'prijsWp'];

export const OMVORMER_SOORTEN = {
  string: { label: 'String-omvormer', paneelniveau: false },
  optimizer: { label: 'String met optimizers', paneelniveau: true },
  micro: { label: 'Micro-omvormers', paneelniveau: true },
};
// rendement = Europees gewogen rendement; deellast = rendement bij 10% van het vermogen; vermogen = AC-vermogen als % van de Wp.
// prijs = vaste prijs (omvormer, gateway), prijsPaneel = per paneel (optimizer of micro); levensduur = tot vervanging.
export const OMVORMERS = {
  string: { label: 'String-omvormer (SMA, Huawei, GoodWe, Fronius)', omvSoort: 'string', omvRendement: 97.5, omvDeellast: 94.5, omvVermogen: 90, omvPrijs: 900, omvPrijsPaneel: 0, omvLevensduur: 13 },
  stringBudget: { label: 'String-omvormer budget (Growatt e.d.)', omvSoort: 'string', omvRendement: 97, omvDeellast: 93, omvVermogen: 90, omvPrijs: 600, omvPrijsPaneel: 0, omvLevensduur: 12 },
  optimizer: { label: 'String + optimizers (SolarEdge)', omvSoort: 'optimizer', omvRendement: 97.5, omvDeellast: 94.5, omvVermogen: 90, omvPrijs: 1100, omvPrijsPaneel: 60, omvLevensduur: 13 },
  micro: { label: 'Micro-omvormers (Enphase IQ8/IQ9)', omvSoort: 'micro', omvRendement: 97, omvDeellast: 94.5, omvVermogen: 87, omvPrijs: 250, omvPrijsPaneel: 190, omvLevensduur: 25 },
  microBudget: { label: 'Micro-omvormers budget (Hoymiles, APsystems)', omvSoort: 'micro', omvRendement: 96.5, omvDeellast: 93, omvVermogen: 90, omvPrijs: 100, omvPrijsPaneel: 90, omvLevensduur: 20 },
};
export const OMVORMER_VELDEN = ['omvSoort', 'omvRendement', 'omvDeellast', 'omvVermogen', 'omvPrijs', 'omvPrijsPaneel', 'omvLevensduur'];

// Schaduw en ongelijke instraling: verlies in % van de opwek (incl. 'mismatch' tussen panelen).
// Met optimizers of micro's zakt alleen het beschaduwde paneel in; bij een string zakt de hele string mee.
// Grove waarden uit praktijkstudies (NREL, Fraunhofer): paneelniveau wint ongeveer de helft van het schaduwverlies terug.
export const SCHADUW = {
  geen: { label: 'Geen schaduw', string: 1, paneel: 0.5 },
  licht: { label: 'Een beetje (schoorsteen of dakkapel, deel van de dag)', string: 8, paneel: 3.5 },
  veel: { label: 'Veel (boom of gebouw, meerdere uren per dag)', string: 20, paneel: 9 },
};

// ---------- fix-22: thuisbatterijen ----------
// Indicaties december 2026 (fabrikanten, Nederlandse prijsvergelijkers), afgerond. kwh = opslag per batterij,
// bruikbaar = % daarvan dat je mag gebruiken, vermogen = laden/ontladen in kW per batterij, rendement = heen en terug (AC),
// sluip = eigen verbruik in W per batterij, prijs = per batterij, installatie = eenmalig, levensduur = jaren tot vervanging.
export const BATTERIJEN = {
  homewizard: { label: 'HomeWizard Plug-In Battery (stekker)', batKwh: 2.7, batBruikbaar: 100, batVermogen: 0.8, batRendement: 85, batSluip: 5, batPrijs: 1300, batInstallatie: 0, batLevensduur: 12 },
  zendure: { label: 'Zendure SolarFlow 2400 AC (stekker)', batKwh: 2.4, batBruikbaar: 95, batVermogen: 0.8, batRendement: 85, batSluip: 10, batPrijs: 1000, batInstallatie: 0, batLevensduur: 12 },
  marstek: { label: 'Marstek Venus E 3.0 (stekker, eigen groep)', batKwh: 5.12, batBruikbaar: 90, batVermogen: 2.5, batRendement: 85, batSluip: 15, batPrijs: 1300, batInstallatie: 250, batLevensduur: 12 },
  vast: { label: 'Vaste batterij 5 kWh (bijv. Huawei LUNA2000, BYD)', batKwh: 5, batBruikbaar: 100, batVermogen: 2.5, batRendement: 90, batSluip: 10, batPrijs: 2600, batInstallatie: 1200, batLevensduur: 15 },
  groot: { label: 'Grote vaste batterij 13,5 kWh (bijv. Tesla Powerwall 3)', batKwh: 13.5, batBruikbaar: 100, batVermogen: 5, batRendement: 89, batSluip: 20, batPrijs: 8500, batInstallatie: 1500, batLevensduur: 15 },
};
export const BATTERIJ_VELDEN = ['batKwh', 'batBruikbaar', 'batVermogen', 'batRendement', 'batSluip', 'batPrijs', 'batInstallatie', 'batLevensduur'];

export const STANDAARD_ZON = {
  aantal: 10, // panelen
  paneel: 'topcon', // fix-21: sleutel uit PANELEN of 'eigen'
  ...PANELEN.topcon, // wp, rendement, lowlight, tempco, degradatie, prijsWp
  omvormer: 'string', // fix-21: sleutel uit OMVORMERS of 'eigen'
  ...OMVORMERS.string,
  schaduw: 'geen',
  batAantal: 0, // fix-22: aantal batterijen (0 = geen)
  batterij: 'homewizard', // fix-22: sleutel uit BATTERIJEN of 'eigen'
  ...BATTERIJEN.homewizard,
  richting: 'zuid',
  helling: 35, // graden (0 = plat)
  overig: 5, // fix-21: % overig verlies: kabels, vuil, sneeuw, afwijking van de opgegeven Wp
  levensduur: 25, // jaar
  installatie: 120, // fix-21: € per paneel voor montage, bekabeling en arbeid (indicatie)
  investering: 4500, // € incl. installatie (0% btw op zonnepanelen bij woningen)
  onderhoud: 0, // € per jaar
  vergoeding: 0.06, // € terugleververgoeding per kWh vanaf 2027
  terugkosten: 0.05, // € terugleverkosten per kWh
  stroomPrijs: null, // eigen € per kWh incl. alles; null = uit het contract
  profiel: 'standaard',
  weer: 'echt', // 'echt' (Open-Meteo) of 'gemiddeld'
};
delete STANDAARD_ZON.label;

const GRENZEN = {
  aantal: [1, 200], wp: [50, 1000], helling: [0, 90], overig: [0, 50], degradatie: [0, 3], levensduur: [5, 40],
  investering: [0, 200000], onderhoud: [0, 5000], vergoeding: [0, 1], terugkosten: [0, 1], stroomPrijs: [0, 5],
  rendement: [10, 30], lowlight: [0, 15], tempco: [-0.6, 0], prijsWp: [0, 5], installatie: [0, 2000],
  batAantal: [0, 10], batKwh: [0.5, 50], batBruikbaar: [50, 100], batVermogen: [0.1, 20], batRendement: [50, 99], batSluip: [0, 100],
  batPrijs: [0, 30000], batInstallatie: [0, 10000], batLevensduur: [3, 30],
  omvRendement: [80, 99.9], omvDeellast: [60, 99.9], omvVermogen: [30, 200], omvPrijs: [0, 20000], omvPrijsPaneel: [0, 1000], omvLevensduur: [3, 40],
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
  // fix-21: typekeuzes; zonder geldige keuze 'eigen' (de losse waarden gelden dan)
  uit.paneel = Object.hasOwn(PANELEN, s.paneel) ? s.paneel : (s.paneel === undefined ? STANDAARD_ZON.paneel : 'eigen');
  uit.omvormer = Object.hasOwn(OMVORMERS, s.omvormer) ? s.omvormer : (s.omvormer === undefined ? STANDAARD_ZON.omvormer : 'eigen');
  if (Object.hasOwn(OMVORMER_SOORTEN, s.omvSoort)) uit.omvSoort = s.omvSoort;
  if (Object.hasOwn(SCHADUW, s.schaduw)) uit.schaduw = s.schaduw;
  if (uit.omvDeellast > uit.omvRendement) uit.omvDeellast = uit.omvRendement;
  uit.batAantal = Math.round(uit.batAantal); // fix-22
  uit.batterij = Object.hasOwn(BATTERIJEN, s.batterij) ? s.batterij : (s.batterij === undefined ? STANDAARD_ZON.batterij : 'eigen');
  return uit;
}

/** fix-21: zet de datasheetwaarden van een paneel- of omvormertype uit de lijst in de instellingen. */
export function kiesPaneel(z, sleutel) {
  if (!Object.hasOwn(PANELEN, sleutel)) return schoneZon({ ...z, paneel: 'eigen' });
  const { label, ...w } = PANELEN[sleutel];
  return schoneZon({ ...z, ...w, paneel: sleutel });
}
export function kiesOmvormer(z, sleutel) {
  if (!Object.hasOwn(OMVORMERS, sleutel)) return schoneZon({ ...z, omvormer: 'eigen' });
  const { label, ...w } = OMVORMERS[sleutel];
  return schoneZon({ ...z, ...w, omvormer: sleutel });
}

/** fix-22: zet de waarden van een batterijtype uit de lijst in de instellingen. */
export function kiesBatterij(z, sleutel) {
  if (!Object.hasOwn(BATTERIJEN, sleutel)) return schoneZon({ ...z, batterij: 'eigen' });
  const { label, ...w } = BATTERIJEN[sleutel];
  return schoneZon({ ...z, ...w, batterij: sleutel });
}
/** fix-22: aanschaf van de batterij(en) incl. installatie; 0 zonder batterij. */
export const batterijKosten = (z) => (z.batAantal > 0 ? z.batAantal * z.batPrijs + z.batInstallatie : 0);

export const kwp = (z) => (z.aantal * z.wp) / 1000;
/** fix-21: dakoppervlak in m²: Wp ÷ (rendement × 1000 W/m²). */
export const oppervlak = (z) => (z.aantal * z.wp) / (z.rendement * 10);
/** fix-21: kosten van de omvormer(s), ook de kosten van een vervanging. */
export const omvormerKosten = (z) => z.omvPrijs + z.aantal * z.omvPrijsPaneel;
/** fix-21: indicatie van de investering uit paneel, omvormer en installatie per paneel. */
export const investeringIndicatie = (z) => z.aantal * z.wp * z.prijsWp + omvormerKosten(z) + z.aantal * z.installatie;

/** fix-21: relatief paneelrendement bij instraling G (W/m²): logaritmisch, 1 bij 1000 W/m², 1 − lowlight bij 200 W/m². */
export function lowLightFactor(g, lowlight) {
  if (g <= 0) return 0;
  const a = lowlight / 100 / Math.log(5);
  return Math.min(1.02, Math.max(0.6, 1 + a * Math.log(Math.max(g, 20) / 1000)));
}
/** fix-21: omvormerrendement bij belasting p (deel van het AC-vermogen): η(p) = a − b/p, door Europees rendement bij p = 0,5 en deellast bij p = 0,1. */
export function omvormerRendement(p, z) {
  if (p <= 0) return 0;
  const e = z.omvRendement / 100; const l = z.omvDeellast / 100;
  const b = (e - l) / 8; const a = e + 2 * b;
  return Math.max(0, a - b / p);
}

// ---------- varianten vergelijken ----------
export const VARIANT_VELDEN = ['aantal', 'richting', 'helling', 'overig', 'investering', 'onderhoud', 'installatie', 'schaduw', 'paneel', ...PANEEL_VELDEN, 'omvormer', ...OMVORMER_VELDEN, 'batAantal', 'batterij', ...BATTERIJ_VELDEN]; // fix-21, fix-22
export const MAX_VARIANTEN = 8;
export function schoneVariant(v) {
  if (!v || typeof v !== 'object') return null;
  const naam = String(v.naam ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 40);
  if (!naam) return null;
  // fix-21: oudere varianten (fix-18) hebben geen paneel- en omvormertype: dan de standaard, met hun eigen Wp
  // fix-22: oudere varianten zonder batterij blijven zonder batterij
  const s = schoneZon({ ...(v.paneel === undefined ? { ...v, paneel: 'eigen' } : v), batAantal: v.batAantal ?? 0 });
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
  const dagRef = GEMIDDELD_KWH_PER_KWP[Number(datum.slice(5, 7)) - 1] / dagenInMaand(datum) / REF_FACTOR;
  return vlak.map((v) => (dagRef * v) / somRef); // kWh per kWp zonder verliezen = gemiddelde W/m² ÷ 1000
}
/** fix-21: gemiddelde luchttemperatuur per klokuur voor een maand (warmst rond 15 uur). */
function gemiddeldeTemp(datum) {
  const m = Number(datum.slice(5, 7)) - 1;
  return Array.from({ length: 24 }, (_, h) => GEM_TEMP[m] + TEMP_SLINGER[m] * Math.cos(((h - 15) * Math.PI) / 12));
}

// ---------- instraling ophalen (Open-Meteo, werkelijk weer) ----------
const API = 'https://archive-api.open-meteo.com/v1/archive';
const cache = new Map();

/**
 * Instraling op het paneelvlak (W/m², gemiddelde van het voorgaande uur) per datum en klokuur.
 * Alleen coördinaten (afgerond op 0,01°), de periode, hellingshoek en richting gaan naar Open-Meteo.
 * Geeft Map datum -> [24] (W/m² over het uur dat op dat klokuur begint).
 * fix-21: ook de luchttemperatuur (°C) per uur, in Map datum -> [24] onder .temp van het resultaat.
 */
export async function haalInstraling(loc, van, tot, helling, azimut) {
  const sleutel = [loc.lat, loc.lon, van, tot, helling, azimut].join('|');
  if (cache.has(sleutel)) return cache.get(sleutel);
  const url = new URL(API);
  url.search = new URLSearchParams({
    latitude: String(loc.lat), longitude: String(loc.lon), start_date: van, end_date: tot,
    hourly: 'global_tilted_irradiance,temperature_2m', tilt: String(helling), azimuth: String(azimut), timezone: 'Europe/Amsterdam',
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
    const lucht = json?.hourly?.temperature_2m || [];
    const uit = new Map(); const temp = new Map();
    tijd.forEach((t, i) => {
      // fix-21: temperatuur op tijdstip T (momentopname) hoort bij het klokuur van T; bewaar per datum en uur
      if (typeof t === 'string' && Number.isFinite(lucht[i]) && lucht[i] > -50 && lucht[i] < 60) {
        const d = t.slice(0, 10); if (!temp.has(d)) temp.set(d, new Array(24).fill(null));
        temp.get(d)[Number(t.slice(11, 13))] = lucht[i];
      }
      if (typeof t !== 'string' || !Number.isFinite(w[i]) || w[i] < 0 || w[i] > 1500) return;
      // De waarde op tijdstip T is het gemiddelde over T-1 uur tot T: dat hoort bij het klokuur dat om T-1 begint.
      let datum = t.slice(0, 10); let uur = Number(t.slice(11, 13)) - 1;
      if (uur < 0) { const d = new Date(`${datum}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - 1); datum = d.toISOString().slice(0, 10); uur = 23; }
      if (!uit.has(datum)) uit.set(datum, new Array(24).fill(null));
      const rij = uit.get(datum);
      rij[uur] = (rij[uur] ?? 0) + w[i]; // de dubbele klokuur bij de overgang naar wintertijd telt op
    });
    for (const [d, rij] of uit) if (rij.filter((v) => v === null).length > 2) uit.delete(d); else uit.set(d, rij.map((v) => v ?? 0));
    uit.temp = temp; // fix-21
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
  // fix-21: verliezen per stap; schaduw/mismatch hangt af van string of paneelniveau
  const soort = OMVORMER_SOORTEN[z.omvSoort] || OMVORMER_SOORTEN.string;
  const schaduw = SCHADUW[z.schaduw] || SCHADUW.geen;
  const vastVerlies = (1 - (soort.paneelniveau ? schaduw.paneel : schaduw.string) / 100) * (1 - z.overig / 100);
  const acMax = (p * deel * z.omvVermogen) / 100; // kW AC per richting (bij oost-west: een MPPT-ingang of micro's per kant)
  const stap = { ideaal: 0, lowlight: 0, temp: 0, dc: 0, ac: 0, afgekapt: 0 };
  // fix-22: batterij; het rendement heen en terug wordt gelijk verdeeld over laden en ontladen
  const bat = z.batAantal > 0 ? {
    cap: (z.batAantal * z.batKwh * z.batBruikbaar) / 100, kw: z.batAantal * z.batVermogen,
    eta: Math.sqrt(z.batRendement / 100), sluip: (z.batAantal * z.batSluip) / 1000,
  } : null;
  let soc = 0;
  const maanden = new Map();
  const seizoen = new Map(SEIZOENEN.map((s) => [s.sleutel, { dagen: 0, verbruik: new Array(24).fill(0), opwek: new Array(24).fill(0), eigen: new Array(24).fill(0), laad: new Array(24).fill(0), uit: new Array(24).fill(0) }]));
  let gemiddeldGebruikt = 0; let zonderContract = 0; let bestaandeTerug = 0;
  for (const r of dagen) {
    const verbruik = verbruikPerUur(r, z.profiel);
    const opwek = new Array(24).fill(0);
    for (const az of richting.azimuts) {
      const bron = instraling?.get(az);
      const echt = bron?.get(r.datum);
      let g; // W/m² op het paneelvlak per klokuur
      if (echt) g = echt;
      else { g = gemiddeldeDag(r.datum, z, az, loc).map((v) => v * 1000); if (instraling) gemiddeldGebruikt += deel; }
      const gemT = gemiddeldeTemp(r.datum);
      const lucht = echt ? bron.temp?.get(r.datum) : null;
      for (let h = 0; h < 24; h++) {
        if (!(g[h] > 0)) continue;
        const ideaal = (g[h] / 1000) * p * deel; // kWh bij 25 °C en zonder verliezen
        const na1 = ideaal * lowLightFactor(g[h], z.lowlight);
        const tLucht = Number.isFinite(lucht?.[h]) ? lucht[h] : gemT[h];
        const na2 = na1 * Math.max(0, 1 + (z.tempco / 100) * (tLucht + CEL_K * g[h] - 25));
        const dc = na2 * vastVerlies;
        let ac = acMax > 0 ? dc * omvormerRendement(dc / acMax, z) : 0;
        if (ac > acMax) { stap.afgekapt += ac - acMax; ac = acMax; }
        stap.ideaal += ideaal; stap.lowlight += na1; stap.temp += na2; stap.dc += dc; stap.ac += ac;
        opwek[h] += ac;
      }
    }
    const prijs = z.stroomPrijs !== null ? { prijs: z.stroomPrijs, metContract: true } : stroomPrijsPerKwh(t, kostInst, r.datum);
    if (!prijs.metContract) zonderContract++;
    bestaandeTerug += (r.terug_normaal ?? 0) + (r.terug_dal ?? 0);
    const sl = r.datum.slice(0, 7);
    if (!maanden.has(sl)) maanden.set(sl, { maand: sl, sleutel: sl, dagen: 0, verbruik: 0, opwek: 0, eigen: 0, terug: 0, net: 0, eigenEuro: 0, terugWaarde: 0, laad: 0, uit: 0, sluip: 0 });
    const m = maanden.get(sl); m.dagen++;
    const mnd = Number(r.datum.slice(5, 7));
    const s = seizoen.get(SEIZOENEN.find((x) => x.maanden.includes(mnd)).sleutel); s.dagen++;
    for (let h = 0; h < 24; h++) {
      const eigen = Math.min(verbruik[h], opwek[h]);
      let terug = opwek[h] - eigen; let net = verbruik[h] - eigen;
      let laad = 0; let uit = 0; let sluipNet = 0;
      if (bat) { // fix-22
        // sluipverbruik uit de batterij, of van het net als hij leeg is
        const uitBat = Math.min(soc, bat.sluip); soc -= uitBat; sluipNet = bat.sluip - uitBat;
        if (terug > 0) { laad = Math.min(terug, bat.kw, (bat.cap - soc) / bat.eta); soc += laad * bat.eta; terug -= laad; }
        if (net > 0) { uit = Math.min(net, bat.kw, soc * bat.eta); soc -= uit / bat.eta; net -= uit; }
        m.laad += laad; m.uit += uit; m.sluip += bat.sluip;
        s.laad[h] += laad; s.uit[h] += uit;
      }
      m.verbruik += verbruik[h]; m.opwek += opwek[h]; m.eigen += eigen;
      m.terug += terug; m.net += net + sluipNet;
      // besparing t.o.v. alles van het net: (verbruik − wat je nog van het net haalt) × prijs
      m.eigenEuro += (eigen + uit - sluipNet) * prijs.prijs; m.terugWaarde += terug * prijs.prijs;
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
  const jaar = { verbruik: 0, opwek: 0, eigen: 0, terug: 0, net: 0, eigenEuro: 0, terugWaarde: 0, laad: 0, uit: 0, sluip: 0 };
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
    const laad = gem(x.laad); const uit = gem(x.uit); // fix-22
    return {
      ...s, dagen: x.dagen,
      uren: verbruik.map((v, h) => ({
        sleutel: h, uur: h, verbruik: v, opwek: opwek[h], eigen: eigen[h], laad: laad[h], uit: uit[h],
        net: Math.max(0, v - eigen[h] - uit[h]), terug: Math.max(0, opwek[h] - eigen[h] - laad[h]),
      })),
    };
  });
  const netto = z.investering + batterijKosten(z); // fix-22: batterij telt mee
  const lijn = terugverdienPunten(netto, besparing, z);
  // fix-21: verliezen als % van de opwek zonder verliezen (bij 25 °C)
  const pct = (a, b) => (a > 0 ? (100 * (a - b)) / a : 0);
  const verliezen = {
    lowlight: pct(stap.ideaal, stap.lowlight), temp: pct(stap.lowlight, stap.temp), schaduwOverig: pct(stap.temp, stap.dc),
    omvormer: pct(stap.dc, stap.ac + stap.afgekapt), afgekapt: stap.dc > 0 ? (100 * stap.afgekapt) / stap.dc : 0, totaal: pct(stap.ideaal, stap.ac),
  };
  return {
    rijen, jaar, seizoenen, kwp: p, verliezen, besparing, metSaldering, gemPrijs, netto,
    dagen: dagen.length, maandenTeller,
    // fix-22: zelf gebruikt = niet teruggeleverd (direct of via de batterij); zelf opgewekt = direct + uit de batterij
    eigenPct: jaar.opwek > 0 ? (100 * (jaar.opwek - jaar.terug)) / jaar.opwek : 0,
    zelfPct: jaar.verbruik > 0 ? (100 * (jaar.eigen + jaar.uit)) / jaar.verbruik : 0,
    cycli: bat && bat.cap > 0 ? jaar.uit / bat.cap : 0, // volle cycli per jaar
    specifiek: p > 0 ? jaar.opwek / p : 0,
    gemiddeldeDagen: Math.round(gemiddeldGebruikt), zonderContract, bestaandeTerug,
    terugverdientijd: lijn.tijd, levensduurSaldo: lijn.punten[lijn.punten.length - 1]?.saldo ?? 0, punten: lijn.punten,
  };
}

/**
 * Cumulatief saldo per jaar, met degradatie van de panelen. Terugverdientijd geïnterpoleerd binnen het jaar.
 * fix-21: in elk jaar waarin de omvormer aan vervanging toe is (en de panelen nog langer meegaan) gaan de omvormerkosten eraf.
 * fix-22: hetzelfde voor de batterij(en).
 */
export function terugverdienPunten(netto, besparing, z, horizon = z.levensduur) {
  const punten = [{ jaar: 0, saldo: -netto }];
  let saldo = -netto; let tijd = netto <= 0 ? 0 : null;
  for (let j = 1; j <= horizon; j++) {
    const vervang = z.omvLevensduur && j % z.omvLevensduur === 0 && j < z.levensduur ? omvormerKosten(z) : 0;
    const batVervang = z.batAantal > 0 && z.batLevensduur && j % z.batLevensduur === 0 && j < horizon ? z.batAantal * z.batPrijs : 0;
    const opbrengst = besparing * (1 - z.degradatie / 100) ** (j - 1) - z.onderhoud - vervang - batVervang;
    const vorig = saldo; saldo += opbrengst;
    if (tijd === null && saldo >= 0 && opbrengst > 0) tijd = j - 1 + (-vorig / opbrengst);
    punten.push({ jaar: j, saldo });
  }
  return { punten, tijd };
}
