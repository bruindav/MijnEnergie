// fix-13: alleen dagen t/m vandaag opvragen (anders weigert Open-Meteo het hele verzoek) en per jaar opvragen,
//         zodat één mislukt verzoek niet alle temperaturen kost.
// fix-12: locatie per adres (plaats of postcode via de geocoder van Open-Meteo); temperaturen opnieuw ophalen.
// fix-3: ontbrekende dagtemperaturen aanvullen via Open-Meteo (gratis, zonder sleutel, CORS).
// Open-Meteo levert historische weerdata (ERA5-heranalyse) voor een coördinaat; standaard
// De Bilt, net als het KNMI-station 260 uit de overdracht. Er gaat alleen een datumbereik en
// deze vaste coördinaat naar Open-Meteo, geen verbruiksgegevens.

export const LOCATIE = { naam: 'De Bilt', lat: 52.10, lon: 5.18 };
const API = 'https://archive-api.open-meteo.com/v1/archive';
const MAX_DAGEN_PER_VERZOEK = 366; // fix-13: per jaar

function bereiken(datums) {
  const uit = [];
  let start = null; let vorige = null;
  for (const d of datums) {
    const t = Date.parse(`${d}T00:00:00Z`);
    if (start === null) { start = d; vorige = t; continue; }
    const aaneengesloten = t - vorige <= 14 * 86400000; // kleine gaten samen ophalen
    const telang = (t - Date.parse(`${start}T00:00:00Z`)) / 86400000 >= MAX_DAGEN_PER_VERZOEK;
    if (!aaneengesloten || telang) { uit.push([start, new Date(vorige).toISOString().slice(0, 10)]); start = d; }
    vorige = t;
  }
  if (start !== null) uit.push([start, new Date(vorige).toISOString().slice(0, 10)]);
  return uit;
}

/**
 * Vult temp_gem/temp_min/temp_max aan voor dagen zonder temperatuur.
 * Geeft {dagen, aangevuld, ontbreekt} terug; gooit niet bij netwerkfouten maar meldt ze.
 */
export async function vulTemperaturenAan(dagen, locatie = LOCATIE) {
  const vandaag = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Amsterdam' });
  const zonder = dagen.filter((d) => (d.temp_gem === null || d.temp_gem === undefined) && d.datum <= vandaag).map((d) => d.datum);
  if (!zonder.length) return { dagen, aangevuld: 0, ontbreekt: 0, fout: null };
  const gevonden = new Map();
  let fout = null;
  for (const [van, tot] of bereiken(zonder)) {
    const url = new URL(API);
    url.search = new URLSearchParams({
      latitude: String(locatie.lat), longitude: String(locatie.lon),
      start_date: van, end_date: tot,
      daily: 'temperature_2m_mean,temperature_2m_min,temperature_2m_max',
      timezone: 'Europe/Amsterdam',
    }).toString();
    try {
      const antwoord = await fetch(url, { referrerPolicy: 'no-referrer', credentials: 'omit' });
      if (!antwoord.ok) {
        let reden = '';
        try { reden = String((await antwoord.json()).reason || '').slice(0, 120); } catch { /* geen JSON */ }
        throw new Error(`Open-Meteo gaf status ${antwoord.status}${reden ? `: ${reden}` : ''}`);
      }
      const json = await antwoord.json();
      const tijd = json?.daily?.time || [];
      const gem = json.daily.temperature_2m_mean || [];
      const min = json.daily.temperature_2m_min || [];
      const max = json.daily.temperature_2m_max || [];
      tijd.forEach((d, i) => {
        if (typeof d === 'string' && Number.isFinite(gem[i])) {
          gevonden.set(d, { temp_gem: rond(gem[i]), temp_min: Number.isFinite(min[i]) ? rond(min[i]) : null, temp_max: Number.isFinite(max[i]) ? rond(max[i]) : null });
        }
      });
    } catch (e) {
      fout = e.message;
    }
  }
  let aangevuld = 0;
  const nieuw = dagen.map((d) => {
    if (d.temp_gem !== null && d.temp_gem !== undefined) return d;
    const t = gevonden.get(d.datum);
    if (!t) return d;
    aangevuld++;
    return { ...d, ...t };
  });
  return { dagen: nieuw, aangevuld, ontbreekt: zonder.length - aangevuld, fout };
}

const rond = (v) => Math.round(v * 10) / 10;

// ---------- fix-12: locatie zoeken ----------
const GEO_API = 'https://geocoding-api.open-meteo.com/v1/search';

/** Controleert een opgeslagen locatie; geeft null bij iets ongeldigs. */
export function schoneLocatie(l) {
  if (!l || typeof l !== 'object') return null;
  const lat = Number(l.lat); const lon = Number(l.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;
  const naam = String(l.naam ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 80) || `${lat.toFixed(2)}, ${lon.toFixed(2)}`;
  return { naam, lat: Math.round(lat * 100) / 100, lon: Math.round(lon * 100) / 100 };
}

/**
 * Zoekt een plaats of postcode in Nederland. Alleen de ingetypte zoekterm gaat naar Open-Meteo.
 * Coördinaten worden afgerond op 0,01° (ongeveer 1 km): genoeg voor het weer, niet herleidbaar tot een huis.
 */
export async function zoekLocatie(tekst) {
  const q = String(tekst ?? '').trim().slice(0, 60);
  if (q.length < 2) throw new Error('Typ een plaatsnaam of postcode.');
  const url = new URL(GEO_API);
  url.search = new URLSearchParams({ name: q, count: '5', language: 'nl', format: 'json', countryCode: 'NL' }).toString();
  const antwoord = await fetch(url, { referrerPolicy: 'no-referrer', credentials: 'omit' });
  if (!antwoord.ok) throw new Error(`Locatie zoeken mislukt (status ${antwoord.status}).`);
  const json = await antwoord.json();
  const r = (json.results || [])[0];
  if (!r) throw new Error(`Geen plaats gevonden voor "${q}". Probeer een plaatsnaam of de vier cijfers van de postcode.`);
  const naam = [r.name, r.admin2 && r.admin2 !== r.name ? r.admin2 : null].filter(Boolean).join(', ');
  return schoneLocatie({ naam, lat: r.latitude, lon: r.longitude });
}
