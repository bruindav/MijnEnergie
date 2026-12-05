// fix-3: ontbrekende dagtemperaturen aanvullen via Open-Meteo (gratis, zonder sleutel, CORS).
// Open-Meteo levert historische weerdata (ERA5-heranalyse) voor een coördinaat; standaard
// De Bilt, net als het KNMI-station 260 uit de overdracht. Er gaat alleen een datumbereik en
// deze vaste coördinaat naar Open-Meteo, geen verbruiksgegevens.

export const LOCATIE = { naam: 'De Bilt', lat: 52.10, lon: 5.18 };
const API = 'https://archive-api.open-meteo.com/v1/archive';
const MAX_DAGEN_PER_VERZOEK = 3700;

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
  const zonder = dagen.filter((d) => d.temp_gem === null || d.temp_gem === undefined).map((d) => d.datum);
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
      if (!antwoord.ok) throw new Error(`Open-Meteo gaf status ${antwoord.status}`);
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
