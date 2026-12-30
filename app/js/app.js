// fix-41: Verbruik, Stroom: kaart Dynamisch contract (wat had je betaald, naast je huidige contract).
// fix-40: Verbruik: keuze Stroom of Gas geldt voor het hele tabblad; tegels Stroomkosten (marktprijs en totaalprijs) en
//         Gaskosten (totaalprijs).
// fix-39: tabblad Verbruik: één kaart Overzicht (P1-kaart, Kerncijfers en periodegrafiek samen) met steeds het vorige jaar;
//         nieuwe P1-dagen worden ook aangevuld als de app open blijft staan.
// fix-38: controlestap toont de opbouw van het maandtotaal; duidelijker wat het wis-vinkje weggooit.
// fix-37: bij het inladen kiezen of het bestand de P1-meting overschrijft; dagen worden nooit opgeteld.
// fix-36: import eerst controleren en bevestigen (ImportVoorstel), daarna ongedaan te maken; vervangen kies je per import.
// fix-35: P1-kaart met vermogen per kwartier en overzicht per week, maand en jaar.
// fix-32: Per uur uit de P1-meter staat nu bij Verbruik: dagtotaal, lopend uur, dagnavigatie, elke 5 minuten verversen.
// fix-29: kaart Actuele stroomprijs (per uur, huidig uur, totaal met opslag en energiebelasting).
// fix-28: Actuele gasprijs: ontbreekt de prijs van vandaag, dan duidelijk "laatst bekende prijs" met datum.
// fix-27: Offerte toetsen: bij de gas- en stroombedragen in kleine letters de gebruikte prijs per eenheid.
// fix-26: Offerte toetsen: rijen Minder gaskosten / Extra stroomkosten met uitleg (i); offertekolom uit de prijzen in de offerte.
// fix-25: weersafhankelijke aanvoer (stooklijn) in de warmtepompsimulatie; COP per dag uit de buitentemperatuur.
// fix-24: aanvoertemperatuur in de warmtepompsimulatie (SCOP uit aanvoertemperatuur), uitleg en types.
// fix-23: Simulatie, hybride warmtepomp: kaart Offerte toetsen (offertecijfers naast eigen verbruik en prijzen).
// fix-20: P1-meter: standen uit Firestore omrekenen naar dagen (aanvullen) en verbruik per uur van één dag tonen.
// fix-22: zonnepanelen: thuisbatterij(en) kiezen, kaart Thuisbatterij met aantal en types.
// fix-21: zonnepanelen: paneeltype en omvormertype kiezen of eigen datasheetwaarden; types vergelijken; verliezen per oorzaak.
// fix-18: Simulatie: keuze hybride warmtepomp of zonnepanelen; zonnepanelen-simulatie per uur (zon.js).
// fix-17: tabblad Simulatie (hybride warmtepomp: kosten en terugverdientijd; warm water/koken en stroomprijs instelbaar).
// fix-15: contracten per periode en netbeheer per netbeheerder in het tabblad Kosten.
// fix-14: tabblad Kosten (kosten per maand naar onderdeel, vergelijking met vast tarief).
// fix-13: adressenblok compacter; temperaturen tot gisteren uit het archief, recente dagen uit de verwachting.
// fix-12: weerlocatie per adres; temperaturen opnieuw ophalen.
// fix-10: meerdere adressen; elk adres heeft eigen gegevens.
// fix-9: tabblad Gasprijs (actuele dagprijs, gemiddelde prijzen, voordeel t.o.v. vast).
// fix-1: koppelt gegevens, berekeningen en grafieken aan de pagina.
// fix-6: stroom als tweede energiedrager; meterstanden importeren; alle datasets in opslag en backup.
// fix-5: jaarkeuze bij de kerncijfers.
// fix-4: toont 'lokaal' als versie wanneer de app niet via de publicatie-workflow draait.
// fix-3: exports van de leverancier (xlsx/csv, meerdere tegelijk) inlezen, samenvoegen en temperaturen aanvullen.
// fix-2: lokale database (IndexedDB) voor iedereen; inloggen met Google + Firebase voor de eigenaar.
// Veiligheid: gebruikersdata komt alleen via textContent / d3 .text() op de pagina, nooit via innerHTML.
/* global d3 */
import { leesCsv, dekking, kaleRijen } from './data.js';
import { DRAGERS, controleer, naarWeergave, snoei } from './drager.js';
import { schoneMetingen, p1NaarDagen, urenVanDag, volgendeDag, somVanUren, vermogenVanDag } from './p1.js'; // fix-20, fix-32: somVanUren
import { SOORTEN, bereik, schuif, plusDagen, voegDragers, periodeOverzicht, vulDagenAan, jaarEerder, reeksen } from './overzicht.js'; // fix-35, fix-36, fix-39
import { standenNaarDagen } from './meterstanden.js';
import { leesImportBestand, voegSamen } from './import.js';
import { maakImportPlan, isVoorbeeld, p1Overlap, metP1Keuze, maandOpbouw } from './importplan.js'; // fix-36
import { vulTemperaturenAan, LOCATIE, zoekLocatie } from './temperatuur.js';
import { perPeriode, standaardKernjaar, maandOverJaren, volleJaren, MIN_DAGEN_MAAND } from './bereken.js';
import { maandLijnen, spreiding, jaarKleur, fmt, zetDrager, prijsLijnen, voordeelStaven, fmtM3Prijs, periodeLabel, kostenStaven, simulatieStaven, terugverdienGrafiek, zonStaven, uurStaven, stroomUurStaven, vermogenLijn, overzichtStaven, tempLijnen, contractStaven } from './grafieken.js';
import { laadTarieven, laadDagprijzen, prijsPerPeriode, ebTarief, STANDAARD_OPSLAG, BTW, laadStroomprijzen, laadEbStroom, STANDAARD_OPSLAG_STROOM, laadStroomhistorie } from './gasprijs.js';
import { vulKosten } from './dagkosten.js'; // fix-40
import { GEBRUIK, schoneKeuze, uitContract, vergelijkPeriodes, vergelijkContract, maxVan } from './contractkeuze.js'; // fix-41
import {
  ONDERDELEN, kostenPerMaand, laadStroomTarieven, schoneKosten, // fix-14
  NETBEHEERDERS, contractenVan, schoonContract, overlap, sorteerContracten, laadNetbeheer, laadLeveranciers, netbeheerPerMaand, MAX_CONTRACTEN, // fix-15
} from './kosten.js';
import { schoneSimulatie, referentiePeriodes, simuleer, terugverdienLijn, schoonType, schoneTypes, TYPE_VELDEN, MAX_TYPES,
  schoneOfferte, offerteIngevuld, maxDekking, toetsOfferte, effectieveScop, T_REF, offerteEuros } from './simulatie.js'; // fix-17, fix-23, fix-24, fix-25
import {
  RICHTINGEN, PROFIELEN, schoneZon, kwp, schoneVariant, schoneVarianten, VARIANT_VELDEN, MAX_VARIANTEN,
  haalInstraling, zonPeriodes, stroomInPeriode, simuleerZon, SEIZOENEN,
  PANELEN, OMVORMERS, OMVORMER_SOORTEN, SCHADUW, PANEEL_VELDEN, OMVORMER_VELDEN, kiesPaneel, kiesOmvormer,
  oppervlak, omvormerKosten, investeringIndicatie,
  BATTERIJEN, BATTERIJ_VELDEN, kiesBatterij, batterijKosten,
} from './zon.js'; // fix-18, fix-21, fix-22
import { LokaleOpslag, exporteerBackup, leesBackup, HOOFDADRES, schoneNaam, nieuwAdresId } from './opslag.js';
import { firebaseConfig } from './firebase-config.js';

const MAANDEN = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december'];
const $ = (id) => document.getElementById(id);

const lokaal = new LokaleOpslag();
let opslag = lokaal;
let fb = null; // firebase.js-module, alleen geladen als er een configuratie is
const staat = {
  // per drager de opgeslagen (kale) rijen
  data: { gas: { rijen: [], bron: null, bijgewerkt: null }, stroom: { rijen: [], bron: null, bijgewerkt: null } },
  drager: 'gas',
  dagen: [], // weergave van de gekozen drager (zie drager.js)
  metriek: 'm3',
  maand: null,
  jaarSpreiding: null,
  adressen: [], // fix-10: [{id, naam}]
  adres: HOOFDADRES,
};

// ---------- hulpjes ----------
function el(tag, tekst, klasse) {
  const e = document.createElement(tag);
  if (tekst !== undefined && tekst !== null) e.textContent = tekst;
  if (klasse) e.className = klasse;
  return e;
}
function melding(id, tekst, soort = '') {
  const m = $(id);
  m.textContent = tekst;
  m.className = `melding ${soort}`;
}
function datumNL(s) {
  return new Date(`${s}T12:00:00Z`).toLocaleDateString('nl-NL', { day: 'numeric', month: 'long', year: 'numeric' });
}
function vulSelect(select, opties, waarde) {
  select.replaceChildren(...opties.map(([w, t]) => {
    const o = el('option', t); o.value = w; if (String(w) === String(waarde)) o.selected = true; return o;
  }));
}
function segment(id, sleutel) {
  $(id).addEventListener('click', (e) => {
    const knop = e.target.closest('button[data-waarde]');
    if (!knop) return;
    for (const b of $(id).querySelectorAll('button')) {
      const aan = b === knop; b.classList.toggle('aan', aan); b.setAttribute('aria-pressed', String(aan));
    }
    staat[sleutel] = knop.dataset.waarde;
    teken();
  });
}

// ---------- tabbladen ----------
const TABS = ['verbruik', 'kosten', 'gasprijs', 'simulatie', 'gegevens'];
function kiesTab(naam) {
  for (const t of TABS) {
    const aan = t === naam;
    $(`tab-${t}`).setAttribute('aria-selected', String(aan));
    $(`paneel-${t}`).hidden = !aan;
  }
  if (naam === 'verbruik') { teken(); verversP1(); } // grafieken hebben de breedte van een zichtbaar paneel nodig
  if (naam === 'gasprijs') tekenGasprijs();
  if (naam === 'kosten') tekenKosten();
  if (naam === 'simulatie') tekenSimulatie();
}

// ---------- gegevens laden ----------
const info = () => DRAGERS[staat.drager];
const heeftData = (drager) => staat.data[drager].rijen.length > 0;

/** Kiest de energiedrager voor het tabblad Verbruik en past teksten en keuzes aan. */
function activeer(drager) {
  staat.drager = drager;
  const i = info();
  document.body.dataset.drager = drager;
  zetDrager(i);
  for (const e of document.querySelectorAll('[data-label]')) {
    const w = { eenheid: i.eenheid, verbruik: i.verbruik, 'verbruik-eenheid': `${i.verbruik} (${i.eenheid})`, 'verbruik-klein': i.verbruik.toLowerCase(), deel2: i.deel[1][0].toUpperCase() + i.deel[1].slice(1) }[e.dataset.label];
    if (w !== undefined) e.textContent = w;
  }
  $('titel-spreiding').textContent = i.weer ? 'Hoe kouder, hoe meer gas' : 'Temperatuur en stroomverbruik';
  for (const b of $('kies-drager').querySelectorAll('button')) {
    const aan = b.dataset.waarde === drager; b.classList.toggle('aan', aan); b.setAttribute('aria-pressed', String(aan));
  }
  $('drager-balk').hidden = !(heeftData('gas') && heeftData('stroom'));
  if (!i.weer && ['m3_per_graaddag', 'euro'].includes(staat.metriek)) {
    staat.metriek = 'm3';
    for (const b of $('kies-metriek').querySelectorAll('button')) {
      const aan = b.dataset.waarde === 'm3'; b.classList.toggle('aan', aan); b.setAttribute('aria-pressed', String(aan));
    }
  }
  staat.dagen = naarWeergave(drager, staat.data[drager].rijen);
  staat.bron = staat.data[drager].bron;
  staat.bijgewerkt = staat.data[drager].bijgewerkt;
  if (staat.dagen.length) {
    const jaren = [...new Set(staat.dagen.map((d) => d.jaar))];
    staat.jaarSpreiding = jaren[jaren.length - 1];
    staat.maand = staat.dagen[staat.dagen.length - 1].maand;
    vulKeuzes();
  }
  toonStatus();
  teken();
  tekenGasprijs();
  tekenKosten();
  tekenSimulatie();
  if (staat.adressen.length) toonTempStatus();
}

/** Bewaart de rijen van één drager en toont ze. rijen zijn al gecontroleerd (drager.js). */
async function zetDataset(drager, rijen, bron, bewaren = true, bijgewerkt = null) {
  staat.data[drager] = { rijen, bron, bijgewerkt };
  if (bewaren) {
    await opslag.bewaar(DRAGERS[drager].dataset, { bron, rijen });
    staat.data[drager].bijgewerkt = new Date().toISOString();
  }
}

/** Kiest na het laden welke drager getoond wordt: de huidige als die data heeft, anders de eerste met data. */
function toonBesteDrager(voorkeur = staat.drager) {
  const keuze = heeftData(voorkeur) ? voorkeur : (['gas', 'stroom'].find(heeftData) || 'gas');
  activeer(keuze);
}

async function laadVoorbeeld() {
  // fix-36: nooit ongevraagd echte gasgegevens overschrijven
  const echt = heeftData('gas') && !isVoorbeeld(staat.data.gas.bron);
  // eslint-disable-next-line no-alert
  if (echt && !window.confirm(`Voorbeelddata laden vervangt je eigen ${aantalDagen(staat.data.gas.rijen.length)} gas van "${adresNaam()}". Weet je het zeker?`)) return;
  wisImportStap();
  try {
    const antwoord = await fetch('voorbeelddata/voorbeeld_gas_per_dag.csv');
    if (!antwoord.ok) throw new Error('Voorbeelddata niet gevonden.');
    const { dagen } = leesCsv(await antwoord.text());
    await zetDataset('gas', kaleRijen(dagen), 'Voorbeelddata (verzonnen verbruik, echte KNMI-temperaturen)');
    toonBesteDrager('gas');
    melding('melding-import', `Voorbeelddata geladen: ${dagen.length} dagen.`, 'ok');
    kiesTab('verbruik');
  } catch (fout) {
    melding('melding-import', fout.message, 'fout');
  }
}

// ---------- weergave ----------
function vulKeuzes() {
  const jaren = [...new Set(staat.dagen.map((d) => d.jaar))];
  vulSelect($('kies-jaar-spreiding'), [['', 'Geen jaar uitlichten'], ...jaren.map((j) => [j, String(j)])], staat.jaarSpreiding);
  vulSelect($('kies-maand'), MAANDEN.map((m, i) => [i + 1, m]), staat.maand);
}

function toonStatus() {
  const heeft = staat.dagen.length > 0;
  $('geen-data').hidden = heeft;
  $('met-data').hidden = !heeft;
  const status = $('opslag-status');
  status.replaceChildren();
  const rij = (k, v) => { status.append(el('dt', k), el('dd', v)); };
  rij('Opslag', opslag.naam);
  if (staat.adressen.length > 1) rij('Adres', adresNaam());
  if (opslag.soort === 'firebase') rij('Gebruikers-ID', opslag.uid);
  toonInlog();
  for (const d of Object.values(DRAGERS)) {
    const ds = staat.data[d.naam];
    if (!ds.rijen.length) { rij(d.titel, 'geen gegevens'); continue; }
    const eerste = ds.rijen[0].datum; const laatste = ds.rijen[ds.rijen.length - 1].datum;
    rij(d.titel, `${datumNL(eerste)} t/m ${datumNL(laatste)} (${ds.rijen.length} dagen) · bron: ${ds.bron || 'onbekend'}${ds.bijgewerkt ? ` · opgeslagen ${new Date(ds.bijgewerkt).toLocaleString('nl-NL')}` : ''}`);
  }
  if (!heeft) {
    $('dekking').textContent = '';
    $('samenvatting').textContent = 'Houd je energieverbruik bij en vergelijk het met andere periodes en het weer.';
    return;
  }
  // fix-39: gas en stroom staan samen in het overzicht, dus ook hier allebei.
  const delen = [];
  let temp = false;
  for (const d of Object.values(DRAGERS)) {
    if (!heeftData(d.naam)) continue;
    const dk = dekking(naarWeergave(d.naam, staat.data[d.naam].rijen));
    temp = temp || dk.heeftTemp;
    const extra = [];
    if (dk.ontbrekend.length) extra.push(`${dk.ontbrekend.length} ${dk.ontbrekend.length === 1 ? 'dag ontbreekt' : 'dagen ontbreken'}`);
    if (dk.geschat.length) extra.push(`${dk.geschat.length} ${dk.geschat.length === 1 ? 'dag' : 'dagen'} (deels) geschat`);
    delen.push(`${d.titel}: ${datumNL(dk.eerste)} t/m ${datumNL(dk.laatste)}${extra.length ? ` (${extra.join(', ')})` : ''}.`);
  }
  if (!temp) delen.push('Er zijn geen temperaturen, dus graaddagen en temperatuurgrafieken ontbreken.');
  $('dekking').textContent = delen.join(' ');
}

// ---------- opslag kiezen: lokaal of Firebase ----------
function toonInlog() {
  const metCloud = Boolean(firebaseConfig);
  $('cloud-blok').hidden = !metCloud;
  const ingelogd = opslag.soort === 'firebase';
  $('knop-inloggen').hidden = ingelogd;
  $('knop-uitloggen').hidden = !ingelogd;
  $('knop-lokaal-naar-cloud').hidden = !ingelogd;
  toonP1Kaart(); // fix-20
  $('opslag-uitleg').textContent = ingelogd
    ? 'Je gegevens staan in je eigen Firebase-database en zijn beschikbaar op elk apparaat waarop je inlogt. Een backup downloaden kan nog steeds.'
    : 'Je gegevens staan in een lokale database in deze browser op dit apparaat. Er gaat niets naar een server. Maak af en toe een backup: als je de browsergegevens wist, ben je ze anders kwijt.';
}

// ---------- adressen (fix-10) ----------
const ADRES_SLEUTEL = 'mijnenergie.adres'; // laatst gekozen adres per opslagsoort (alleen een id)
function onthoudAdres(id) {
  try { localStorage.setItem(`${ADRES_SLEUTEL}.${opslag.soort}`, id); } catch { /* niet erg */ }
}
function vorigAdres() {
  try { return localStorage.getItem(`${ADRES_SLEUTEL}.${opslag.soort}`); } catch { return null; }
}
const adresNaam = (id = staat.adres) => staat.adressen.find((a) => a.id === id)?.naam || 'Mijn adres';

/** fix-12: plek voor het weer van het gekozen adres; zonder eigen plek De Bilt. */
const weerLocatie = (id = staat.adres) => staat.adressen.find((a) => a.id === id)?.locatie || LOCATIE;

function toonTempStatus() {
  $('weer-plaats').textContent = weerLocatie().naam;
  const rijen = [...staat.data.gas.rijen, ...staat.data.stroom.rijen];
  if (!rijen.length) { $('temp-status').textContent = `Weer voor dit adres: ${weerLocatie().naam}.`; return; }
  const met = rijen.filter((r) => r.temp_gem !== null && r.temp_gem !== undefined).length;
  $('temp-status').textContent = `Weer voor dit adres: ${weerLocatie().naam}. ${met.toLocaleString('nl-NL')} van ${rijen.length.toLocaleString('nl-NL')} dagen hebben een temperatuur.`;
}

async function zetLocatie(id, tekst) {
  try {
    melding('melding-adres', 'Plaats zoeken…');
    const locatie = await zoekLocatie(tekst);
    staat.adressen = staat.adressen.map((a) => (a.id === id ? { ...a, locatie } : a));
    await opslag.bewaarAdressen(staat.adressen);
    toonAdressen();
    melding('melding-adres', `Weer voor "${adresNaam(id)}": ${locatie.naam}.`, 'ok');
    const heeft = heeftData('gas') || heeftData('stroom');
    // eslint-disable-next-line no-alert
    if (id === staat.adres && heeft && window.confirm(`De temperaturen van "${adresNaam(id)}" opnieuw ophalen voor ${locatie.naam}? De bestaande temperaturen van dit adres worden vervangen.`)) {
      await haalTemperaturenOpnieuw();
    }
  } catch (fout) { melding('melding-adres', fout.message, 'fout'); }
}

/** fix-12: alle temperaturen van het gekozen adres vervangen door die van zijn weerlocatie. */
async function haalTemperaturenOpnieuw() {
  if (!heeftData('gas') && !heeftData('stroom')) { melding('melding-import', 'Er zijn nog geen gegevens voor dit adres.', 'let-op'); return; }
  const plek = weerLocatie();
  const knop = $('knop-temperaturen');
  knop.disabled = true;
  melding('melding-import', `Temperaturen ophalen voor ${plek.naam}…`);
  try {
    const leeg = (r) => ({ ...r, temp_gem: null, temp_min: null, temp_max: null });
    const regels = [];
    let gas = staat.data.gas.rijen.map(leeg);
    let stroom = staat.data.stroom.rijen.map(leeg);
    let fout = null; let ontbreekt = 0;
    if (gas.length) {
      const t = await vulTemperaturenAan(gas, plek); gas = t.dagen; fout = t.fout || fout; ontbreekt += t.ontbreekt;
      regels.push(`Gas: ${t.aangevuld} dagen met temperatuur.`);
    }
    if (stroom.length) {
      const gasTemp = new Map(gas.filter((g) => g.temp_gem !== null).map((g) => [g.datum, g]));
      stroom = stroom.map((d) => (gasTemp.has(d.datum) ? { ...d, temp_gem: gasTemp.get(d.datum).temp_gem, temp_min: gasTemp.get(d.datum).temp_min, temp_max: gasTemp.get(d.datum).temp_max } : d));
      const t = await vulTemperaturenAan(stroom, plek); stroom = t.dagen; fout = t.fout || fout; ontbreekt += t.ontbreekt;
      regels.push(`Stroom: ${stroom.filter((d) => d.temp_gem !== null).length} dagen met temperatuur.`);
    }
    if (gas.length) await zetDataset('gas', controleer('gas', gas), staat.data.gas.bron);
    if (stroom.length) await zetDataset('stroom', controleer('stroom', stroom), staat.data.stroom.bron);
    toonBesteDrager();
    if (ontbreekt) regels.push(`${ontbreekt} dagen zonder temperatuur${fout ? ` (${fout})` : ' (de laatste dagen komen er na een paar dagen bij)'}.`);
    melding('melding-import', `Temperaturen opgehaald voor ${plek.naam} (Open-Meteo).\n${regels.join('\n')}`, fout ? 'let-op' : 'ok');
  } catch (fout) {
    melding('melding-import', `Temperaturen ophalen mislukt: ${fout.message}`, 'fout');
  } finally {
    knop.disabled = false;
  }
}

let adresInBewerking = null; // fix-13: id van het adres waarvan het wijzigpaneel open staat

function toonAdressen() {
  const meer = staat.adressen.length > 1;
  $('adres-balk').hidden = !meer;
  vulSelect($('kies-adres'), staat.adressen.map((a) => [a.id, a.naam]), staat.adres);
  $('inladen-adres').textContent = meer ? ` · ${adresNaam()}` : '';
  if (meer) $('adressen-kaart').open = true;
  toonTempStatus();
  const lijst = $('adreslijst');
  lijst.replaceChildren();
  for (const a of staat.adressen) {
    const gekozen = a.id === staat.adres;
    const li = el('li', null, `adres${gekozen ? ' gekozen' : ''}`);
    const kop = el('div', null, 'adres-kop');
    const tekst = el('div', null, 'adres-tekst');
    const naam = el('div', a.naam, 'adres-titel');
    if (gekozen) naam.append(el('span', 'gekozen', 'badge'));
    tekst.append(naam, el('div', `Weer: ${a.locatie ? a.locatie.naam : `${LOCATIE.naam} (standaard)`}`, 'muted klein'));
    const knoppen = el('div', null, 'adres-knoppen');
    if (!gekozen) {
      const kies = el('button', 'Kiezen', 'knop'); kies.type = 'button';
      kies.addEventListener('click', () => wisselAdres(a.id));
      knoppen.append(kies);
    }
    const wijzig = el('button', adresInBewerking === a.id ? 'Sluiten' : 'Wijzigen', 'knop'); wijzig.type = 'button';
    wijzig.setAttribute('aria-expanded', String(adresInBewerking === a.id));
    wijzig.addEventListener('click', () => { adresInBewerking = adresInBewerking === a.id ? null : a.id; toonAdressen(); });
    knoppen.append(wijzig);
    kop.append(tekst, knoppen);
    li.append(kop);
    if (adresInBewerking === a.id) li.append(wijzigPaneel(a));
    lijst.append(li);
  }
}

function wijzigPaneel(a) {
  const form = el('form', null, 'adres-form');
  const veld = (label, waarde, plaatshouder) => {
    const l = el('label', label);
    const i = el('input'); i.type = 'text'; i.maxLength = 60; i.value = waarde; i.placeholder = plaatshouder;
    l.append(i); form.append(l); return i;
  };
  const naam = veld('Naam', a.naam, '');
  const plaats = veld('Plaats voor het weer', '', a.locatie ? `nu: ${a.locatie.naam}` : `nu: ${LOCATIE.naam} (standaard)`);
  const bar = el('div', null, 'bar');
  const opslaan = el('button', 'Opslaan', 'knop primair'); opslaan.type = 'submit';
  bar.append(opslaan);
  if (a.id !== HOOFDADRES) {
    const weg = el('button', 'Adres verwijderen', 'knop gevaar rechts'); weg.type = 'button';
    weg.addEventListener('click', () => verwijderAdres(a.id));
    bar.append(weg);
  }
  form.append(bar);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (schoneNaam(naam.value) && schoneNaam(naam.value) !== a.naam) await hernoemAdres(a.id, naam.value);
    if (plaats.value.trim()) await zetLocatie(a.id, plaats.value);
    adresInBewerking = null;
    toonAdressen();
  });
  return form;
}

async function hernoemAdres(id, naam) {
  const schoon = schoneNaam(naam);
  if (!schoon) { toonAdressen(); return; }
  try {
    staat.adressen = staat.adressen.map((a) => (a.id === id ? { ...a, naam: schoon } : a));
    await opslag.bewaarAdressen(staat.adressen);
    toonAdressen();
    melding('melding-adres', `Naam opgeslagen: ${schoon}.`, 'ok');
  } catch (fout) { melding('melding-adres', `Opslaan mislukt: ${fout.message}`, 'fout'); }
}

function toonNieuwForm(open) {
  $('adres-nieuw').hidden = !open;
  $('knop-adres-nieuw').hidden = open;
  $('knop-adres-nieuw').setAttribute('aria-expanded', String(open));
  if (open) $('in-nieuw-adres').focus();
}

async function voegAdresToe() {
  const naam = schoneNaam($('in-nieuw-adres').value);
  if (!naam) { melding('melding-adres', 'Geef het adres eerst een naam.', 'let-op'); return; }
  if (staat.adressen.length >= 20) { melding('melding-adres', 'Je kunt maximaal 20 adressen hebben.', 'let-op'); return; }
  try {
    const nieuw = { id: nieuwAdresId(), naam };
    staat.adressen = [...staat.adressen, nieuw];
    await opslag.bewaarAdressen(staat.adressen);
    $('in-nieuw-adres').value = '';
    const plaats = $('in-nieuw-plaats').value.trim();
    $('in-nieuw-plaats').value = '';
    toonNieuwForm(false);
    await wisselAdres(nieuw.id);
    if (plaats) await zetLocatie(nieuw.id, plaats);
    melding('melding-adres', `Adres "${naam}" toegevoegd en gekozen${plaats ? ` (weer: ${weerLocatie(nieuw.id).naam})` : ''}. Lees hieronder de gegevens voor dit adres in.`, 'ok');
  } catch (fout) { melding('melding-adres', `Toevoegen mislukt: ${fout.message}`, 'fout'); }
}

async function verwijderAdres(id) {
  const naam = adresNaam(id);
  // eslint-disable-next-line no-alert
  if (!window.confirm(`Adres "${naam}" en al zijn gegevens verwijderen? Dit kan niet ongedaan worden gemaakt. Maak eerst een backup als je ze wilt bewaren.`)) return;
  try {
    await opslag.verwijderAdres(id);
    staat.adressen = staat.adressen.filter((a) => a.id !== id);
    if (staat.adres === id) await wisselAdres(HOOFDADRES); else toonAdressen();
    melding('melding-adres', `Adres "${naam}" is verwijderd.`, 'ok');
  } catch (fout) { melding('melding-adres', `Verwijderen mislukt: ${fout.message}`, 'fout'); }
}

async function wisselAdres(id) {
  wisImportStap(); // fix-36: een voorstel hoort bij één adres
  melding('melding-import', ''); melding('melding-opslag', '');
  staat.adres = id;
  opslag.kiesAdres(id);
  onthoudAdres(id);
  await laadDatasets();
  toonAdressen();
}

async function laadUitOpslag() {
  staat.adressen = await opslag.adressen();
  const vorig = vorigAdres();
  staat.adres = staat.adressen.some((a) => a.id === vorig) ? vorig : HOOFDADRES;
  opslag.kiesAdres(staat.adres);
  await laadDatasets();
  toonAdressen();
}

async function laadDatasets() {
  const opgeslagen = (await opslag.laad()) || {};
  for (const d of Object.values(DRAGERS)) {
    const ds = opgeslagen[d.dataset];
    let rijen = [];
    if (ds?.rijen?.length) {
      try { rijen = snoei(d.naam, controleer(d.naam, ds.rijen)).rijen; } catch { rijen = []; /* beschadigde opslag: leeg */ }
    }
    staat.data[d.naam] = { rijen, bron: ds?.bron ?? null, bijgewerkt: ds?.bijgewerkt ?? null };
  }
  ov.dag = null; // fix-39: ander adres of andere opslag begint bij de nieuwste dag
  p1.recent = null;
  p1.poging = 0;
  p1.mislukt = false;
  toonBesteDrager();
}

async function wisselOpslag(gebruiker) {
  if (importStap.voorstel) melding('melding-import', 'Je opslag is gewisseld door in- of uitloggen. Kies je bestanden opnieuw.', 'let-op'); // fix-36
  wisImportStap();
  if (!gebruiker) {
    opslag = lokaal;
    await laadUitOpslag();
    return;
  }
  const cloud = new fb.FirebaseOpslag(gebruiker);
  try {
    opslag = cloud;
    await laadUitOpslag();
    melding('melding-opslag', `Ingelogd als ${gebruiker.email || gebruiker.uid}.`, 'ok');
    werkP1Bij({ stil: true }); // fix-20: nieuwe P1-dagen automatisch aanvullen
  } catch (fout) {
    opslag = lokaal;
    await laadUitOpslag();
    if (fb.geenToegang(fout)) {
      melding('melding-opslag', `Dit account heeft geen toegang tot de cloudopslag van deze installatie. Je gegevens blijven lokaal. (Gebruikers-ID: ${gebruiker.uid})`, 'let-op');
    } else {
      melding('melding-opslag', `Cloudopslag niet bereikbaar: ${fout.message}. Je werkt nu lokaal.`, 'fout');
    }
    try { await fb.logUit(); } catch { /* al uitgelogd */ }
  }
}

async function startCloud() {
  if (!firebaseConfig) return;
  try {
    fb = await import('./firebase.js');
    await fb.startFirebase(firebaseConfig);
    fb.bijInlogWijziging((gebruiker) => { wisselOpslag(gebruiker); });
  } catch (fout) {
    fb = null;
    $('cloud-blok').hidden = true;
    melding('melding-opslag', `Cloudopslag kon niet starten: ${fout.message}`, 'fout');
  }
}

// beterAlsLager: true/false kleurt het verschil groen/rood; null = neutraal (bv. graaddagen: het weer is geen prestatie)
function tegel(label, waarde, eenheid, verschil, beterAlsLager = true, toelichting = '') {
  const t = el('div', null, 'card tile');
  t.append(el('div', label, 'lbl'));
  const groot = el('div', null, 'big');
  groot.append(el('span', waarde));
  if (eenheid) groot.append(el('span', ` ${eenheid}`, 'eenheid'));
  t.append(groot);
  if (verschil !== null && verschil !== undefined) {
    const goed = beterAlsLager ? verschil < 0 : verschil > 0;
    const klasse = beterAlsLager === null || Math.abs(verschil) < 0.5 ? 'neutraal' : goed ? 'goed' : 'slecht';
    const pijl = verschil > 0 ? '▲' : verschil < 0 ? '▼' : '';
    t.append(el('div', `${pijl} ${fmt.pct(verschil)} ${toelichting}`.trim(), `chg ${klasse}`));
  } else if (toelichting) {
    t.append(el('div', toelichting, 'chg neutraal'));
  }
  return t;
}

// fix-9: info-knop bij een tegel; de uitleg klapt open onder de waarde.
function metInfo(t, id, inhoud, label = 'Uitleg en gemiddelde prijs') { // fix-16: label instelbaar
  const knop = el('button', 'i', 'info-knop');
  knop.type = 'button';
  knop.setAttribute('aria-expanded', 'false');
  knop.setAttribute('aria-controls', id);
  knop.setAttribute('aria-label', label);
  const vak = el('div', null, 'info-tekst');
  vak.id = id; vak.hidden = true;
  vak.append(...inhoud);
  knop.addEventListener('click', () => {
    const open = vak.hidden;
    vak.hidden = !open; knop.setAttribute('aria-expanded', String(open));
  });
  t.querySelector('.lbl').append(knop);
  t.append(vak);
  return t;
}

// fix-16: uitleg bij graaddagen (stond eerder in de voettekst).
function graaddagInfo() {
  const plek = weerLocatie()?.naam;
  return [
    el('p', 'Graaddagen geven aan hoe koud het was. Per dag: 18 °C min de gemiddelde buitentemperatuur, nooit minder dan 0. Een dag van 8 °C telt dus als 10 graaddagen, een dag van 20 °C als 0.'),
    el('p', 'Hoe meer graaddagen, hoe meer je moet stoken. Een hoger getal dan vorig jaar betekent een kouder jaar.'),
    el('p', `De temperaturen komen van Open-Meteo${plek ? ` voor ${plek}` : ''}. Meer in docs/rekenregels.md.`),
  ];
}
function m3GraaddagInfo() {
  return [
    el('p', 'Je gasverbruik gedeeld door het aantal graaddagen. Zo reken je het weer weg: daalt dit getal, dan stookte je echt zuiniger en niet alleen omdat het warmer was.'),
    el('p', 'Warm water en koken tellen ook mee in je verbruik; daardoor is het getal in warme maanden hoger.'),
  ];
}

/** Gemiddelde gasprijs (kale marktprijs) van een periode uit het overzicht, met uitleg wat er wel en niet in zit. */
function prijsInfo(o, naamNu, naamToen) {
  const nu = o.gasprijs;
  const jaar = Number(o.van.slice(0, 4));
  const uit = [];
  if (nu.nu === null) { uit.push(el('p', 'Voor deze periode zijn geen kosten bekend.')); return uit; }
  const kop = el('p');
  kop.append(document.createTextNode(`Gemiddelde gasprijs ${naamNu}: `), el('b', fmtM3Prijs(nu.nu)),
    document.createTextNode(` (over ${nu.dagen} ${nu.dagen === 1 ? 'dag' : 'dagen'} met kosten, gewogen naar je verbruik).`));
  uit.push(kop);
  if (nu.toen !== null) uit.push(el('p', `Dezelfde dagen in ${naamToen}: ${fmtM3Prijs(nu.toen)}.`));
  if (nu.dagen < o.aantal.gas) uit.push(el('p', 'Dagen uit de P1-meter hebben geen kosten; die komen erbij als je het bestand van je leverancier inleest.'));
  uit.push(el('p', 'Deze prijs is de kale marktprijs per uur (de inkoopprijs), keer je verbruik in dat uur:'));
  const eb = prijs.tarieven ? ebTarief(prijs.tarieven, jaar) : null;
  const lijst = el('ul');
  lijst.append(
    el('li', '✓ inclusief btw'),
    el('li', `✗ zonder opslag van je leverancier (ingesteld: ${fmtM3Prijs(prijs.opslag)})`),
    el('li', `✗ zonder energiebelasting${eb !== null ? ` (${jaar}: ${fmtM3Prijs(eb)} incl. btw)` : ''}`),
    el('li', '✗ zonder netbeheerkosten en vaste leveringskosten (die betaal je per dag of maand, niet per m³)'),
  );
  uit.push(lijst);
  const totaal = nu.nu + prijs.opslag + (eb ?? 0);
  uit.push(el('p', eb !== null
    ? `Met opslag en energiebelasting betaalde je dus ongeveer ${fmtM3Prijs(totaal)}, zonder vaste kosten. Meer in het tabblad Prijzen.`
    : 'Meer in het tabblad Prijzen.'));
  return uit;
}

/** fix-40: uitleg bij Stroomkosten (marktprijs, totaalprijs) en Gaskosten (totaalprijs). */
function kostenInfo(k, o, naamNu) {
  const gas = k === 'gasTotaal';
  const jaar = Number(o.van.slice(0, 4));
  const eenheid = gas ? 'm³' : 'kWh';
  const perEenheid = (v) => (gas ? fmtM3Prijs(v) : `€ ${getalNL(v, 3)} per kWh`);
  const uit = [];
  if (o.gemPrijs[k] !== null) {
    const kop = el('p');
    kop.append(document.createTextNode(`Gemiddeld ${naamNu}: `), el('b', perEenheid(o.gemPrijs[k])), document.createTextNode(', gewogen naar je verbruik.'));
    uit.push(kop);
  }
  const lijst = el('ul');
  const li = (t) => lijst.append(el('li', t));
  if (k === 'stroomEuro') {
    const { opslagStroom } = prijs;
    uit.push(el('p', 'De kale marktprijs van elke dag (de inkoopprijs), apart gemiddeld over de normaal- en de daluren, keer je verbruik in die uren. Het is een benadering: binnen die uren verschilt de prijs per uur.'));
    li('✓ inclusief btw');
    li(`✗ zonder opslag van je leverancier (ingesteld: ${perEenheid(opslagStroom)})`);
    li('✗ zonder energiebelasting, netbeheerkosten en vaste leveringskosten');
    uit.push(lijst, el('p', `Bron stroomprijzen: ${prijs.stroomhistorie.bron}.`));
    return uit;
  }
  const eb = gas ? ebTarief(prijs.tarieven, jaar) : prijs.ebStroom(jaar);
  uit.push(el('p', `Wat je per ${eenheid} betaalt bij een dynamisch contract:`));
  li('✓ marktprijs incl. btw');
  li(`✓ opslag van je leverancier (${perEenheid(gas ? prijs.opslag : prijs.opslagStroom)}, aan te passen bij Prijzen)`);
  li(`✓ energiebelasting van dat jaar${ov.soort === 'alles' ? '' : ` (${jaar}: ${perEenheid(eb)} incl. btw)`}`);
  li(`✗ zonder netbeheerkosten en vaste leveringskosten${gas ? '' : ', en zonder de vermindering energiebelasting'}`);
  uit.push(lijst, el('p', 'Had je in deze periode een vast contract, of wil je de vaste kosten erbij? Kijk dan in het tabblad Kosten.'));
  return uit;
}

function cel(rij, tekst, klasse) { rij.append(el('td', tekst, klasse)); }

function tekenMaandtabel() {
  const rijen = maandOverJaren(staat.dagen, Number(staat.maand));
  const tbody = $('tabel-maand').tBodies[0];
  tbody.replaceChildren();
  if (!rijen.length) { const r = el('tr'); const c = el('td', 'Geen gegevens voor deze maand.'); c.colSpan = 9; r.append(c); tbody.append(r); return; }
  for (const r of rijen) {
    const tr = el('tr');
    cel(tr, String(r.jaar));
    cel(tr, String(r.dagen), r.dagen < MIN_DAGEN_MAAND ? 'onvolledig' : '');
    cel(tr, fmt.m3(r.m3));
    cel(tr, fmt.pct(r.m3_vs_vorig_pct), r.m3_vs_vorig_pct === null ? '' : r.m3_vs_vorig_pct < 0 ? 'goed' : 'slecht');
    cel(tr, fmt.euro(r.euro), 'alleen-gas');
    cel(tr, fmt.temp(r.temp_gem));
    cel(tr, fmt.gd(r.graaddagen));
    cel(tr, fmt.eff(r.m3_per_graaddag), 'alleen-gas');
    cel(tr, r.nacht_pct === null ? '—' : `${Math.round(r.nacht_pct)}%`);
    tbody.append(tr);
  }
}

function tekenJaartabel() {
  const jaren = perPeriode(staat.dagen, 'jaar');
  const vol = new Set(volleJaren(jaren).map((j) => j.jaar));
  const onvolledig = jaren.filter((j) => !vol.has(j.jaar)).map((j) => `${j.jaar} (${j.dagen} dagen)`);
  const laatste = staat.dagen.at(-1).datum;
  $('jaren-uitleg').textContent = `${info().titel} t/m ${datumNL(laatste)}${p1Actief() ? '; vandaag telt hier pas mee als de dag voorbij is' : ''}.${onvolledig.length ? ` Onvolledige jaren: ${onvolledig.join(', ')}.` : ''}`;
  const tbody = $('tabel-jaar').tBodies[0];
  tbody.replaceChildren();
  for (const r of jaren) {
    const tr = el('tr', null, vol.has(r.jaar) ? '' : 'onvolledig');
    cel(tr, String(r.jaar)); cel(tr, String(r.dagen)); cel(tr, fmt.m3Heel(r.m3)); cel(tr, fmt.euro(r.euro), 'alleen-gas');
    cel(tr, fmt.temp(r.temp_gem)); cel(tr, fmt.temp(r.temp_min)); cel(tr, fmt.temp(r.temp_max));
    cel(tr, fmt.gd(r.graaddagen)); cel(tr, fmt.eff(r.m3_per_graaddag), 'alleen-gas');
    cel(tr, r.nacht_pct === null ? '—' : `${Math.round(r.nacht_pct)}%`);
    tbody.append(tr);
  }
}

function teken() {
  if (!staat.dagen.length || $('paneel-verbruik').hidden || typeof d3 === 'undefined') return;
  const eersteJaar = staat.dagen[0].jaar;
  tekenOverzicht(); // fix-39

  const jaren = maandLijnen($('grafiek-maanden'), perPeriode(staat.dagen, 'maand'), staat.metriek, eersteJaar, MIN_DAGEN_MAAND);
  const legenda = $('legenda-jaren');
  legenda.replaceChildren(...jaren.map((j) => {
    const s = el('span'); const sw = el('i', null, 'sw sw-lijn'); sw.style.background = jaarKleur(j, eersteJaar);
    s.append(sw, document.createTextNode(String(j))); return s;
  }));

  tekenMaandtabel();
  tekenJaartabel();
  spreiding($('grafiek-spreiding'), staat.dagen, staat.jaarSpreiding ? Number(staat.jaarSpreiding) : null);
}

async function metTemperaturen(dagen, regels, meldId = 'melding-import') { // fix-20: meldId
  if (!$('in-temperatuur').checked) return dagen;
  melding(meldId, `${regels.join('\n')}\nTemperaturen ophalen…`);
  const plek = weerLocatie();
  const t = await vulTemperaturenAan(dagen, plek);
  if (t.aangevuld) regels.push(`   Temperaturen van ${t.aangevuld} dagen aangevuld (Open-Meteo, ${plek.naam}).`);
  if (t.ontbreekt) regels.push(`   ${t.ontbreekt} dagen nog zonder temperatuur${t.fout ? ` (${t.fout})` : ' (recente dagen komen er na een paar dagen bij)'}.`);
  return t.dagen;
}

// ---------- fix-20: P1-meter ----------
const p1 = { bezig: false, laatste: null, dagen: null, recent: null, poging: 0, mislukt: false }; // fix-39: recent = laatst opgehaalde dagen
const p1Actief = () => opslag.soort === 'firebase' && staat.adres === HOOFDADRES && typeof opslag.p1Dagen === 'function';

function toonP1Kaart() {
  const aan = p1Actief();
  $('p1-kaart').hidden = !aan;
  if (!aan) return;
  const status = $('p1-status');
  status.replaceChildren();
  const rij = (k, v) => { status.append(el('dt', k), el('dd', v)); };
  if (!p1.laatste) {
    rij('Laatste meting', p1.dagen === null ? 'nog niet opgehaald' : 'geen metingen gevonden');
  } else {
    const tijd = `${String(Math.floor(p1.laatste.min / 60)).padStart(2, '0')}:${String(p1.laatste.min % 60).padStart(2, '0')}`;
    rij('Laatste meting', `${datumNL(p1.laatste.dag)} om ${tijd}`);
  }
}

/** Haalt P1-standen op en vult ontbrekende dagen van gas en stroom aan. stil: alleen melden als er iets nieuw is. */
async function werkP1Bij({ stil = false } = {}) {
  if (!p1Actief() || p1.bezig) return;
  p1.bezig = true;
  p1.poging = Date.now();
  const regels = [];
  try {
    if (!stil) melding('melding-p1', 'P1-metingen ophalen…');
    // Alleen dagen vanaf de laatste bekende dag ophalen; ontbreekt een drager, dan alles.
    const laatst = ['gas', 'stroom'].map((d) => staat.data[d].rijen.at(-1)?.datum || '2000-01-01').sort()[0];
    const per = schoneMetingen(await opslag.p1Dagen(laatst));
    const r = p1NaarDagen(per);
    p1.dagen = per.size;
    p1.mislukt = false;
    if (r.laatste) p1.laatste = r.laatste;
    let nieuw = 0;
    const bron = (drager) => {
      const oud = staat.data[drager].bron || '';
      return (oud.includes('P1-meter') ? oud : (oud ? `${oud.slice(0, 180)} + P1-meter` : 'P1-meter')).slice(0, 200);
    };
    if (r.gas.length) {
      const s1 = voegSamen(staat.data.gas.rijen, r.gas, { alleenAanvullen: true });
      if (s1.toegevoegd) {
        nieuw += s1.toegevoegd;
        regels.push(`Gas: ${s1.toegevoegd} ${s1.toegevoegd === 1 ? 'dag' : 'dagen'} toegevoegd uit de P1-meter.`);
        const gas = await metTemperaturen(controleer('gas', s1.dagen), regels, 'melding-p1');
        await zetDataset('gas', controleer('gas', gas), bron('gas'));
      }
    }
    if (r.stroom.length) {
      const s2 = voegSamen(staat.data.stroom.rijen, r.stroom, { alleenAanvullen: true });
      if (s2.toegevoegd) {
        nieuw += s2.toegevoegd;
        regels.push(`Stroom: ${s2.toegevoegd} ${s2.toegevoegd === 1 ? 'dag' : 'dagen'} toegevoegd uit de P1-meter.`);
        const gasTemp = new Map(staat.data.gas.rijen.filter((g) => g.temp_gem !== null).map((g) => [g.datum, g]));
        let stroom = s2.dagen.map((d) => (d.temp_gem === null && gasTemp.has(d.datum)
          ? { ...d, temp_gem: gasTemp.get(d.datum).temp_gem, temp_min: gasTemp.get(d.datum).temp_min, temp_max: gasTemp.get(d.datum).temp_max } : d));
        stroom = await metTemperaturen(controleer('stroom', stroom), regels, 'melding-p1');
        await zetDataset('stroom', controleer('stroom', stroom), bron('stroom'));
      }
    }
    regels.push(...r.meldingen);
    if (nieuw) toonBesteDrager(staat.drager);
    toonP1Kaart();
    if (nieuw || !stil) {
      // fix-32: duidelijker dat het verbruik per uur van vandaag wél al te zien is.
      if (!nieuw) regels.unshift(per.size ? 'Gas en Stroom zijn bij. Vandaag komt daar morgen als hele dag bij; het verbruik per uur van vandaag tot nu zie je bij Verbruik → Overzicht → Dag.' : 'Nog geen P1-metingen gevonden. Staat de P1-lezer aan en zijn de Firestore-regels ingesteld?');
      melding('melding-p1', regels.join('\n'), nieuw ? 'ok' : (per.size ? '' : 'let-op'));
    }
  } catch (fout) {
    p1.mislukt = true; // fix-39: ook bij stil ophalen zichtbaar in het overzicht
    if (!stil) melding('melding-p1', `P1-metingen ophalen mislukt: ${fout.message}`, 'fout');
  } finally {
    p1.bezig = false;
  }
}

// ---------- fix-39: overzicht (gas en stroom, dit jaar naast vorig jaar) ----------
// dag: null = volg de nieuwste dag, zodat "vandaag" na middernacht vanzelf meeschuift.
const ov = { soort: 'jaar', dag: null, dagweergave: 'uur', beurt: 0 };
const klokje = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
const getalNL = (v, d) => (v === null || v === undefined ? '—' : v.toLocaleString('nl-NL', { minimumFractionDigits: d, maximumFractionDigits: d }));
const nuTijd = () => new Date().toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Amsterdam' });
const laatsteDag = (drager) => staat.data[drager].rijen.at(-1)?.datum ?? null;
/** Nieuwste dag in het overzicht: vandaag met een P1-meter, anders de laatste ingelezen dag. */
const nieuwsteDag = () => (p1Actief() ? vandaagNL() : ['gas', 'stroom'].map(laatsteDag).filter(Boolean).sort().at(-1) ?? vandaagNL());

/** fix-40: tarieven en stroomprijzen per dag. Mislukt er iets, dan ontbreken alleen die kosten. Elke 3 uur opnieuw, want de app blijft soms dagen open. */
const kostenBasis = { tijd: 0, belofte: null };
function laadKostenBasis() {
  if (!kostenBasis.belofte || Date.now() - kostenBasis.tijd > 3 * 3600 * 1000) {
    kostenBasis.tijd = Date.now();
    kostenBasis.belofte = Promise.all([
      prijs.tarieven ? null : laadTarieven().then((t) => { prijs.tarieven = t; }).catch(() => {}),
      prijs.ebStroom ? null : laadEbStroom().then((f) => { prijs.ebStroom = f; }).catch(() => {}),
      laadStroomhistorie().then((h) => { if (h) prijs.stroomhistorie = h; }),
    ]);
  }
  return kostenBasis.belofte;
}

/** P1-metingen die nog niet als dag zijn opgeslagen, tot nu. Eén minuut bewaard, zodat bladeren niets extra ophaalt. */
async function recenteMetingen() {
  const vandaag = vandaagNL();
  const oudst = plusDagen(vandaag, -31);
  const laatste = ['gas', 'stroom'].map((d) => laatsteDag(d) ?? oudst).sort()[0];
  const van = [plusDagen(vandaag, -1), laatste < oudst ? oudst : laatste].sort()[0];
  const r = p1.recent;
  if (r && r.opslag === opslag && r.vandaag === vandaag && r.van <= van && Date.now() - r.tijd < 60000) return r;
  const per = schoneMetingen(await opslag.p1Dagen(van, vandaag));
  p1.recent = { opslag, vandaag, van, tijd: Date.now(), klok: nuTijd(), per };
  return p1.recent;
}

/** Alle dagen: opgeslagen dagen, aangevuld met wat de P1-meter sindsdien heeft gemeten (vandaag tot nu). */
async function overzichtDagen() {
  const dagen = voegDragers(staat.data.stroom.rijen, staat.data.gas.rijen);
  if (!p1Actief()) return { dagen, recent: null, mislukt: false };
  let recent;
  try { recent = await recenteMetingen(); } catch { return { dagen, recent: null, mislukt: true }; }
  const klaar = p1NaarDagen(recent.per);
  vulDagenAan(dagen, voegDragers(klaar.stroom, klaar.gas));
  const som = somVanUren(urenVanDag(recent.per, recent.vandaag));
  if (som.uren) vulDagenAan(dagen, new Map([[recent.vandaag, { datum: recent.vandaag, stroom: som.stroom, terug: som.terug, gas: som.gas }]]));
  return { dagen, recent, mislukt: false };
}

const kortNaam = (d) => periodeLabel(d, 'dag');
/** Naam van een periode, bv. "2026", "december 2026", "22 dec – 28 dec 2026" of "28 dec 2026". */
function periodeNaam(soort, van, tot) {
  if (soort === 'jaar') return van.slice(0, 4);
  if (soort === 'maand') return maandNaam(van.slice(0, 7));
  if (soort === 'week') return `${van.slice(0, 4) === tot.slice(0, 4) ? kortNaam(van).replace(/ \d{4}$/, '') : kortNaam(van)} – ${kortNaam(tot)}`;
  if (soort === 'alles') return `${maandNaam(van.slice(0, 7))} t/m ${maandNaam(tot.slice(0, 7))}`;
  return kortNaam(van);
}

/** Tekent de kaart Overzicht. */
async function tekenOverzicht() {
  if (!staat.dagen.length || $('paneel-verbruik').hidden || typeof d3 === 'undefined') return;
  const beurt = ++ov.beurt; // een later verzoek wint van een trager eerder verzoek
  const { soort } = ov;
  const nieuwste = nieuwsteDag();
  const dag = ov.dag ?? nieuwste;
  const isDag = soort === 'dag';
  const [{ dagen, recent, mislukt }] = await Promise.all([overzichtDagen(), laadKostenBasis()]);
  vulKosten(dagen, {
    stroom: prijs.stroomhistorie?.per ?? null, opslagStroom: prijs.opslagStroom, opslagGas: prijs.opslag,
    ebStroom: prijs.ebStroom ?? null, ebGas: prijs.tarieven ? (jaar) => ebTarief(prijs.tarieven, jaar) : null,
  });
  if (beurt !== ov.beurt) return;
  const vandaag = vandaagNL();
  tekenContractkeuze(dagen, vandaag); // fix-41
  const compleetTot = p1Actief() && !mislukt ? plusDagen(vandaag, -1) : null;
  const o = periodeOverzicht(dagen, soort, dag, vandaag, compleetTot);
  const naamNu = periodeNaam(soort, o.van, o.tot);
  const vanToen = soort === 'alles' ? null : jaarEerder(soort, o.van);
  const totToen = soort === 'alles' ? null : bereik(soort, vanToen ?? o.van).tot;
  const naamToen = vanToen ? periodeNaam(soort, vanToen, totToen) : null;

  // navigatie
  $('ov-navigatie').hidden = soort === 'alles';
  $('ov-dag-veld').hidden = !isDag;
  $('ov-periode').hidden = isDag;
  $('ov-periode').textContent = naamNu;
  $('in-ov-dag').value = dag;
  $('in-ov-dag').max = nieuwste;
  $('knop-ov-vorige').setAttribute('aria-label', `Terug: ${soort}`);
  $('knop-ov-volgende').setAttribute('aria-label', `Verder: ${soort}`);
  $('knop-ov-volgende').disabled = o.tot >= nieuwste;
  $('knop-ov-nu').textContent = p1Actief() ? 'Vandaag' : 'Nieuwste';

  toonGaten(o);
  toonOvTegels(o, soort, naamNu, naamToen, vandaag, dagen);
  toonSamenvatting(dagen, nieuwste, vandaag, compleetTot);

  $('grafiek-ov-temp').hidden = isDag;
  $('grafiek-ov-stroom').hidden = staat.drager !== 'stroom'; // fix-40
  $('grafiek-ov-gas').hidden = staat.drager !== 'gas';
  $('ov-dagkeuze').hidden = true;
  let status = '';
  if (isDag) {
    try {
      status = await tekenOvDag(dag, recent, beurt);
    } catch {
      if (beurt !== ov.beurt) return;
      for (const id of ['grafiek-ov-stroom', 'grafiek-ov-gas']) $(id).replaceChildren();
      $('ov-legenda').hidden = true;
      status = 'Metingen per uur ophalen is mislukt. Controleer je verbinding en probeer het opnieuw.';
    }
    if (beurt !== ov.beurt) return;
  } else {
    const staven = (k, min) => o.rijen.map((r) => ({
      sleutel: r.sleutel, plus: r[k], min: min ? r[min] : null, lopend: r.lopend, vorig: r.vorig ? { sleutel: r.vorig.sleutel, plus: r.vorig[k] } : null,
    }));
    if (staat.drager === 'stroom') overzichtStaven($('grafiek-ov-stroom'), staven('stroom', 'terug'), { soort, eenheid: 'kWh', klasse: 'sim-stroom', label: 'Van het net', titel: 'Stroom' });
    else overzichtStaven($('grafiek-ov-gas'), staven('gas'), { soort, eenheid: 'm³', klasse: 'sim-gas', label: 'Gas', titel: 'Gas' });
    tempLijnen($('grafiek-ov-temp'), o.rijen, soort);
    const heeftToen = o.rijen.some((r) => r.vorig && [staat.drager, 'temp'].some((k) => (r.vorig[k] ?? null) !== null));
    toonOvLegenda(naamNu, heeftToen ? naamToen : null, true);
    if (o.van <= vandaag && vandaag <= o.tot && recent) status = `${soort === 'jaar' || soort === 'alles' ? 'De lopende maand' : 'Vandaag'} is lichter gekleurd.`;
  }
  const slot = [status];
  if (recent && o.tot >= vandaag) slot.push(`Bijgewerkt om ${recent.klok}.`);
  if (mislukt || (p1Actief() && p1.mislukt)) slot.push('De nieuwste metingen ophalen is mislukt; de app probeert het later opnieuw.');
  $('ov-status').textContent = slot.filter(Boolean).join(' ');
}

function toonOvLegenda(naamNu, naamToen, metTemp) {
  const item = (klassen, tekst) => { const s = el('span'); s.append(...klassen.map((k) => el('i', null, `sw ${k}`)), document.createTextNode(tekst)); return s; };
  $('ov-legenda').hidden = !naamToen;
  $('ov-legenda').replaceChildren(...(naamToen
    ? [item([`sw-sim${staat.drager}`, ...(metTemp ? ['sw-temp'] : [])], naamNu), item(['sw-vorig', ...(metTemp ? ['sw-tempvorig'] : [])], naamToen)] : []));
}

/** Meldt dagen zonder meting in de gekozen periode: het totaal is dan te laag. */
function toonGaten(o) {
  const delen = [];
  for (const k of [staat.drager]) { // fix-40
    const lijst = o.gaten[k];
    if (!lijst.length) continue;
    const r = reeksen(lijst);
    const tekst = r.slice(-3).map(([a, b]) => (a === b ? kortNaam(a) : `${kortNaam(a)} t/m ${kortNaam(b)}`)).join(', ');
    delen.push(`${DRAGERS[k].titel}: ${aantalDagen(lijst.length)} zonder meting (${r.length > 3 ? 'onder andere ' : ''}${tekst}).`);
  }
  $('ov-gaten').hidden = !delen.length;
  $('ov-gaten').textContent = delen.length ? `${delen.join(' ')} Het totaal is daardoor te laag.` : '';
}

function toonOvTegels(o, soort, naamNu, naamToen, vandaag, dagen) {
  const isDag = soort === 'dag';
  const isVandaag = isDag && o.van === vandaag;
  const stroom = staat.drager === 'stroom'; // fix-40: alleen de gekozen drager
  const voorbij = o.aantal[staat.drager];
  const tov = (k) => {
    const v = o.vergelijk[k];
    if (!v) return '';
    return `t.o.v. ${naamToen}${!isDag && v.dagen < Math.min(o.aantal[k], voorbij) ? ` (${aantalDagen(v.dagen)} vergeleken)` : ''}`;
  };
  const maak = (k, label, waarde, eenheid, { lager = true, extra = '' } = {}) => {
    const v = o.vergelijk[k];
    let uitleg = tov(k);
    if (!v && isVandaag && ['stroom', 'gas'].includes(k)) {
      const toen = dagen.get(jaarEerder('dag', o.van))?.[k] ?? null;
      uitleg = `vandaag tot nu${toen === null ? '' : `; heel ${naamToen}: ${getalNL(toen, 1)} ${eenheid}`}`;
    } else if (!v && soort !== 'alles') uitleg = 'geen vergelijking mogelijk';
    const t = tegel(label, waarde, eenheid, v ? v.pct : null, lager, uitleg);
    if (extra) t.append(el('div', extra, 'extra'));
    return t;
  };
  const cijfers = { dag: 2, week: 1, maand: 1 }[soort] ?? 0;
  const perDag = (k) => { // vandaag is nog niet voorbij en telt niet mee in het gemiddelde
    if (isDag || !o.aantal[k]) return '';
    return `gemiddeld ${getalNL((o.totaal[k] - (o.van <= vandaag && vandaag <= o.tot ? dagen.get(vandaag)?.[k] ?? 0 : 0)) / o.aantal[k], 1)} ${DRAGERS[k].eenheid} per dag`;
  };
  const dalPct = o.totaal.dal !== null && o.totaal.stroom > 0 && !isVandaag ? `${Math.round((o.totaal.dal / o.totaal.stroom) * 100)}% dal` : '';
  const tegels = [];
  const kosten = (k, label, id) => {
    const aantal = o.aantal[stroom ? 'stroom' : 'gas'];
    const extra = o.aantal[k] < aantal ? `over ${getalNL(o.aantal[k], 0)} van ${aantalDagen(aantal)}` : '';
    tegels.push(metInfo(maak(k, label, fmt.euro(o.totaal[k]), '', { extra }), id, kostenInfo(k, o, naamNu), `Uitleg ${label}`));
  };
  if (stroom) {
    tegels.push(maak('stroom', 'Stroom van het net', getalNL(o.totaal.stroom, cijfers), 'kWh', { extra: [perDag('stroom'), dalPct].filter(Boolean).join(', ') }));
  }
  if (stroom && o.totaal.terug > 0) tegels.push(tegel('Teruggeleverd', getalNL(o.totaal.terug, cijfers), 'kWh', null, null, ''));
  if (stroom) {
    if (o.totaal.stroomEuro !== null) kosten('stroomEuro', 'Stroomkosten (marktprijs)', 'info-stroomkosten');
    else if (o.totaal.stroom !== null) tegels.push(tegel('Stroomkosten (marktprijs)', '—', '', null, null, 'geen stroomprijzen beschikbaar voor deze periode'));
    if (o.totaal.stroomTotaal !== null) kosten('stroomTotaal', 'Stroomkosten (totaalprijs)', 'info-stroomtotaal');
  } else {
    tegels.push(maak('gas', 'Gas', getalNL(o.totaal.gas, cijfers), 'm³', { extra: perDag('gas') }));
  }
  if (!stroom && o.aantal.euro) {
    const deel = o.aantal.euro < o.aantal.gas ? `over ${getalNL(o.aantal.euro, 0)} van ${aantalDagen(o.aantal.gas)}` : '';
    tegels.push(metInfo(maak('euro', 'Gaskosten (marktprijs)', fmt.euro(o.totaal.euro), '', { extra: deel }), 'info-gaskosten', prijsInfo(o, naamNu, naamToen)));
    if (o.totaal.gasTotaal !== null) kosten('gasTotaal', 'Gaskosten (totaalprijs)', 'info-gastotaal');
  }
  if (!stroom && o.aantal.graaddagen && !isDag) {
    const deel = o.aantal.graaddagen < voorbij ? `over ${getalNL(o.aantal.graaddagen, 0)} van ${aantalDagen(voorbij)}` : '';
    tegels.push(metInfo(maak('graaddagen', 'Graaddagen', fmt.gd(o.totaal.graaddagen), '', { lager: null, extra: [deel, 'hoger = kouder'].filter(Boolean).join('; ') }), 'info-graaddagen', graaddagInfo(), 'Uitleg graaddagen'));
    if (o.totaal.m3gd !== null) {
      tegels.push(metInfo(maak('m3gd', 'm³ per graaddag', fmt.eff(o.totaal.m3gd), '', { extra: 'gecorrigeerd voor het weer' }), 'info-m3gd', m3GraaddagInfo(), 'Uitleg m³ per graaddag'));
    }
  }
  if (isDag && o.totaal.temp !== null) tegels.push(tegel('Buitentemperatuur', getalNL(o.totaal.temp, 1), '°C', null, null, `${getalNL(o.totaal.temp_min, 1)} tot ${getalNL(o.totaal.temp_max, 1)} °C`));
  $('ov-tegels').replaceChildren(...tegels);
}

/** Eén dag: stroom per uur of als vermogen per kwartier, en gas per uur, naast dezelfde dag een jaar eerder. */
async function tekenOvDag(dag, recent, beurt) {
  const haal = async (d) => {
    if (recent && d > recent.van) return recent.per;
    return schoneMetingen(await opslag.p1Dagen(d, volgendeDag(d)));
  };
  const eerder = jaarEerder('dag', dag);
  const [per, perToen] = p1Actief() ? await Promise.all([haal(dag), eerder ? haal(eerder) : new Map()]) : [new Map(), new Map()];
  if (beurt !== ov.beurt) return '';
  const uren = urenVanDag(per, dag);
  const k = staat.drager; // fix-40
  const heeft = uren.some((u) => u[k] !== null);
  $('ov-dagkeuze').hidden = !heeft || k !== 'stroom';
  if (!heeft) {
    for (const id of ['grafiek-ov-stroom', 'grafiek-ov-gas']) $(id).replaceChildren();
    toonOvLegenda('', null, false);
    return 'Van deze dag zijn geen metingen per uur; alleen het dagtotaal.';
  }
  const toen = eerder ? urenVanDag(perToen, eerder) : [];
  const heeftToen = toen.some((u) => u[k] !== null);
  const vermogen = vermogenVanDag(per, dag);
  const lopend = uren.find((u) => u.tot !== null);
  const rijen = (min) => uren.map((u, i) => ({
    uur: u.uur, sleutel: u.sleutel, plus: u[k], min: min ? u[min] : null, lopend: u.tot !== null ? `lopend uur, tot ${klokje(u.tot)}` : null,
    vorig: heeftToen ? { plus: toen[i][k], label: kortNaam(eerder) } : null,
  }));
  if (k === 'gas') uurStaven($('grafiek-ov-gas'), rijen(), { eenheid: 'm³', klasse: 'sim-gas', label: 'Gas', titel: 'Gas' });
  else if (ov.dagweergave === 'vermogen') vermogenLijn($('grafiek-ov-stroom'), vermogen);
  else uurStaven($('grafiek-ov-stroom'), rijen('terug'), { eenheid: 'kWh', klasse: 'sim-stroom', label: 'Van het net', titel: 'Stroom' });
  toonOvLegenda(kortNaam(dag), heeftToen ? kortNaam(eerder) : null, false);
  const piek = vermogen.filter((p) => p.afname !== null).reduce((a, b) => (a === null || b.afname > a.afname ? b : a), null);
  const zin = [];
  if (piek && k === 'stroom') zin.push(`Hoogste kwartier: ${getalNL(piek.afname, 0)} W, van ${klokje(piek.van)} tot ${klokje(piek.tot)}.`);
  if (lopend) zin.push(`Laatste meting ${klokje((per.get(dag) || []).at(-1).min)}; het uur van ${lopend.uur}:00 loopt nog en is lichter gekleurd.`);
  if (!heeftToen && eerder) zin.push(`Van ${kortNaam(eerder)} zijn geen metingen per uur, dus die staan niet in de grafiek.`);
  return zin.join(' ');
}

/** Zin bovenin de app; zelfde cijfers als Overzicht → Jaar. */
function toonSamenvatting(dagen, nieuwste, vandaag, compleetTot) {
  const o = periodeOverzicht(dagen, 'jaar', nieuwste, vandaag, compleetTot);
  const jaar = o.van.slice(0, 4);
  const som = [];
  const pct = [];
  for (const k of ['gas', 'stroom']) {
    if (o.totaal[k] === null) continue;
    som.push(`${fmt.m3Heel(o.totaal[k])} ${DRAGERS[k].eenheid} ${k}`);
    if (o.vergelijk[k]) pct.push(`${fmt.pct(o.vergelijk[k].pct)} ${k}`);
  }
  if (!som.length) return;
  const zin = [`In ${jaar}${nieuwste < o.tot || o.tot === vandaag ? ' tot nu toe' : ''} verbruikte je ${som.join(' en ')}.`];
  if (pct.length) zin.push(`Dat is ${pct.join(' en ')} ten opzichte van dezelfde dagen in ${Number(jaar) - 1}.`);
  const w = o.vergelijk.m3gd;
  if (w) zin.push(`Gecorrigeerd voor het weer stookte je ${fmt.pct(Math.abs(w.pct)).replace('+', '')} ${w.pct < 0 ? 'zuiniger' : 'meer'}.`);
  $('samenvatting').textContent = zin.join(' ');
}

// ---------- fix-41: kaart Dynamisch contract (tabblad Verbruik, Stroom) ----------
const euroHeel = (v) => `€ ${getalNL(v, 0)}`;
const dyn = { periode: 'laatste12', formVan: null };
/** Invoer van dit adres; wat ontbreekt komt uit het contract bij Kosten en uit gangbare waarden. */
function dynKeuze() {
  const bewaard = adresKosten().stroomVergelijk ?? null;
  const voorstel = bewaard ? null : uitContract(adresContracten(), vandaagNL());
  const k = bewaard ?? schoneKeuze(voorstel ?? {});
  return { ...k, opslag: k.opslag ?? prijs.opslagStroom, dynVast: k.dynVast ?? 7, voorstel };
}

function vulDynForm(k) {
  const bron = `${staat.adres} ${JSON.stringify(k)}`;
  if (dyn.formVan === bron) return; // niet overschrijven tijdens het typen
  dyn.formVan = bron;
  vulSelect($('dyn-form').querySelector('[data-dyn="gebruik"]'), Object.entries(GEBRUIK).map(([w, g]) => [w, g.label]), k.gebruik);
  for (const i of $('dyn-form').querySelectorAll('[data-dyn]')) {
    if (i.type === 'checkbox') i.checked = k[i.dataset.dyn]; else i.value = k[i.dataset.dyn] ?? '';
  }
}

async function bewaarDynForm() {
  const ruw = { ebJaar: Number(vandaagNL().slice(0, 4)) };
  for (const i of $('dyn-form').querySelectorAll('[data-dyn]')) {
    const veld = i.dataset.dyn;
    if (i.type === 'checkbox') { ruw[veld] = i.checked; continue; }
    if (i.tagName === 'SELECT') { ruw[veld] = i.value; continue; }
    const v = leesGetal(i.value);
    if (i.validity.badInput || (v !== null && !(v >= 0 && v <= maxVan(veld)))) {
      melding('melding-dyn', `Vul bij "${i.closest('label').textContent.trim()}" een bedrag in euro's in, bijvoorbeeld 0,20 en niet 20.`, 'fout');
      return;
    }
    ruw[veld] = v;
  }
  await bewaarKosten({ ...adresKosten(), stroomVergelijk: schoneKeuze(ruw) }, 'Opgeslagen.', 'melding-dyn');
  tekenOverzicht();
}

function tekenContractkeuze(dagen, vandaag) {
  const stroom = prijs.stroomhistorie?.per;
  const periodes = staat.drager === 'stroom' && stroom && prijs.ebStroom ? vergelijkPeriodes(dagen, stroom, vandaag) : [];
  $('dyn-kaart').hidden = !periodes.length;
  if (!periodes.length) return;
  const keuze = dynKeuze();
  vulDynForm(keuze);
  if (!periodes.some((p) => p.sleutel === dyn.periode)) dyn.periode = 'laatste12';
  vulSelect($('kies-dyn-periode'), periodes.map((p) => [p.sleutel, p.label]), dyn.periode);
  const reken = (p) => vergelijkContract(dagen, p, { stroom, eb: prijs.ebStroom, keuze, opslag: keuze.opslag, vandaag });
  const periode = periodes.find((p) => p.sleutel === dyn.periode);
  const r = reken(periode);
  const naam = periode.sleutel === 'laatste12' ? 'de laatste 12 maanden' : periode.label;
  const kwh = (v) => `€ ${getalNL(v, 3)} per kWh`;
  const heel = r.dagen >= 360;

  // Conclusie: onder € 25 per jaar valt het verschil weg tegen de onzekerheid van de berekening.
  let zin = 'Vul hieronder je huidige stroomtarief in, dan zie je het verschil.';
  if (r.tarief) {
    const bedrag = euroHeel(Math.abs(r.verschil));
    if (Math.abs(r.verschil) < (25 * r.dagen) / 365) zin = `In ${naam} waren beide contracten ongeveer even duur (verschil ${bedrag}).`;
    else zin = `In ${naam} was dynamisch ${bedrag} ${r.verschil > 0 ? 'goedkoper' : 'duurder'} geweest dan je huidige tarief.`;
    if (!heel) zin += ` Dat is over ${aantalDagen(r.dagen)}; omgerekend naar een heel jaar ongeveer ${euroHeel(Math.abs(r.perJaar))}.`;
    // De prijzen van nu wegen zwaarder voor een overstap: meld het als de laatste 3 maanden de andere kant op wijzen.
    if (periode.sleutel === 'laatste12') {
      const kort = reken({ van: plusDagen(periode.tot, -89), tot: periode.tot });
      if (kort.dagen >= 60 && Math.abs(kort.verschil) >= 5 && Math.sign(kort.verschil) !== Math.sign(r.verschil)) {
        zin += ` Let op: de laatste 3 maanden was dynamisch juist ${euroHeel(Math.abs(kort.verschil))} ${kort.verschil > 0 ? 'goedkoper' : 'duurder'}.`;
      }
    }
  }
  $('dyn-conclusie').textContent = zin;

  const over = r.dagen < r.dagenVerbruik || !heel ? `over ${aantalDagen(r.dagen)}` : '';
  const opbouw = el('ul');
  for (const [tekst, v] of [['marktprijs', r.markt], ['opslag', r.opslag], ['energiebelasting', r.eb], ['vaste leveringskosten', r.dynVast]]) opbouw.append(el('li', `${tekst}: ${fmt.euro(v)}`));
  const tegels = [metInfo(tegel('Met dynamisch contract', fmt.euro(r.dynamisch), '', null, null, over), 'info-dyn',
    [opbouw, el('p', 'Incl. btw. Netbeheer en de vermindering energiebelasting zijn bij elk contract gelijk en staan er niet bij.')], 'Opbouw dynamisch contract')];
  if (r.tarief) {
    tegels.push(tegel('Met je huidige tarief', fmt.euro(r.contract), '', null, null, over));
    const v = tegel(r.verschil >= 0 ? 'Dynamisch goedkoper' : 'Dynamisch duurder', fmt.euro(Math.abs(r.verschil)), '', null, null, over);
    v.querySelector('.big').classList.add(r.verschil >= 0 ? 'goed' : 'slecht');
    tegels.push(v);
  }
  if (r.omslag !== null) {
    const eb = prijs.ebStroom(Number(vandaag.slice(0, 4)));
    tegels.push(tegel('Omslagpunt', `€ ${getalNL(r.omslag, 3)}`, '/kWh', null, null,
      `Betaal je meer dan dit, dan was dynamisch goedkoper. Met energiebelasting: ${kwh(r.omslag + eb)}.`));
  }
  $('dyn-tegels').replaceChildren(...tegels);

  contractStaven($('grafiek-dyn'), r.maanden);
  const item = (klasse, tekst) => { const s = el('span'); s.append(el('i', null, `sw ${klasse}`), document.createTextNode(tekst)); return s; };
  $('dyn-legenda').hidden = !r.tarief;
  $('dyn-legenda').replaceChildren(item('sw-vorig', 'Met je huidige tarief'), item('sw-simstroom', 'Dynamisch'));

  const tbody = $('tabel-dyn').querySelector('tbody'); tbody.replaceChildren();
  for (const p of periodes.slice(1)) {
    const j = reken(p);
    const tr = el('tr', null, j.dagen < 300 ? 'onvolledig' : '');
    cel(tr, p.label);
    cel(tr, fmt.euro(j.dynamisch)); cel(tr, j.tarief ? fmt.euro(j.contract) : '—');
    cel(tr, j.tarief ? `${euroHeel(Math.abs(j.verschil))} ${j.verschil >= 0 ? 'goedkoper' : 'duurder'}` : '—', j.tarief ? (j.verschil >= 0 ? 'goed' : 'slecht') : '');
    cel(tr, j.kwh > 0 ? `€ ${getalNL(j.markt / j.kwh, 3)}` : '—'); cel(tr, getalNL(j.kwh, 0)); cel(tr, getalNL(j.dagen, 0));
    tbody.append(tr);
  }

  const noten = [];
  if (keuze.voorstel) noten.push(`Je tarief is overgenomen uit je contract${keuze.voorstel.leverancier ? ` (${keuze.voorstel.leverancier})` : ''} bij Kosten. Controleer of het je stroomtarief is.`);
  noten.push('De tabel rekent elk jaar met je huidige tarief, ook als je toen een ander contract had: zo zie je hoe sterk dynamisch per jaar schommelt. Schuingedrukte jaren zijn onvolledig.');
  if (r.dagen < r.dagenVerbruik) noten.push(`${aantalDagen(r.dagenVerbruik - r.dagen)} zonder bekende marktprijs tellen aan beide kanten niet mee.`);
  if (r.terug > 0) noten.push('Teruglevering is verrekend met je verbruik (saldering, tot 2027).');
  noten.push('De kosten zijn geschat uit je verbruik per dag, met een gemiddeld patroon over de dag. Prijzen uit het verleden zeggen niet wat stroom volgend jaar kost.');
  $('dyn-noot').textContent = noten.join(' ');
}

function kiesOvDag(dag) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dag)) return;
  ov.dag = dag >= nieuwsteDag() ? null : dag;
  tekenOverzicht();
}
const schuifOverzicht = (stap) => kiesOvDag(schuif(ov.soort, ov.dag ?? nieuwsteDag(), stap));
function kiesOvKnop(e, sleutel, toegestaan) {
  const knop = e.target.closest('button[data-waarde]');
  if (!knop || !toegestaan.includes(knop.dataset.waarde)) return;
  ov[sleutel] = knop.dataset.waarde;
  for (const b of e.currentTarget.querySelectorAll('button')) {
    b.classList.toggle('aan', b === knop); b.setAttribute('aria-pressed', String(b === knop));
  }
  tekenOverzicht();
}

const P1_VERVERS_MS = 5 * 60 * 1000;
const P1_OPNIEUW_MS = 15 * 60 * 1000;
/**
 * Elke 5 minuten en bij terugkeer naar de app. Voorheen werden voltooide dagen alleen bij het opstarten opgeslagen;
 * bleef de app op de telefoon open staan, dan bleven de kerncijfers op een oudere dag hangen.
 */
async function verversP1() {
  if (!p1Actief() || document.hidden || $('paneel-verbruik').hidden) return;
  const gisteren = plusDagen(vandaagNL(), -1);
  const achter = ['gas', 'stroom'].some((d) => (laatsteDag(d) ?? '') < gisteren);
  if (achter && Date.now() - p1.poging > P1_OPNIEUW_MS) await werkP1Bij({ stil: true });
  tekenOverzicht();
}

// ---------- fix-9: tabblad Gasprijs ----------
const PRIJS_SLEUTEL = 'mijnenergie.prijsinstellingen'; // alleen instellingen, geen verbruiksdata
const prijs = {
  soort: 'levering', vast: 'cbs', eigen: 1.25, opslag: STANDAARD_OPSLAG,
  periode: 'maand', periodeJaar: null, jaar: null,
  tarieven: null, dagprijzen: undefined, fout: null,
  opslagStroom: STANDAARD_OPSLAG_STROOM, stroomprijzen: undefined, ebStroom: undefined, // fix-29
  stroomhistorie: null, // fix-40
};
function laadPrijsInstellingen() {
  try {
    const p = JSON.parse(localStorage.getItem(PRIJS_SLEUTEL) || '{}');
    if (['levering', 'totaal'].includes(p.soort)) prijs.soort = p.soort;
    if (['cbs', 'eigen'].includes(p.vast)) prijs.vast = p.vast;
    if (Number.isFinite(p.eigen) && p.eigen >= 0 && p.eigen <= 5) prijs.eigen = p.eigen;
    if (Number.isFinite(p.opslag) && p.opslag >= 0 && p.opslag <= 2) prijs.opslag = p.opslag;
    if (Number.isFinite(p.opslagStroom) && p.opslagStroom >= 0 && p.opslagStroom <= 1) prijs.opslagStroom = p.opslagStroom;
  } catch { /* geen of ongeldige instellingen: standaardwaarden */ }
  $('in-eigen-tarief').value = prijs.eigen;
  $('in-opslag').value = prijs.opslag;
  $('in-opslag-stroom').value = prijs.opslagStroom;
  $('kies-vast').value = prijs.vast;
  $('blok-eigen').hidden = prijs.vast !== 'eigen';
  for (const b of $('kies-prijssoort').querySelectorAll('button')) {
    const aan = b.dataset.waarde === prijs.soort; b.classList.toggle('aan', aan); b.setAttribute('aria-pressed', String(aan));
  }
}
function bewaarPrijsInstellingen() {
  try {
    localStorage.setItem(PRIJS_SLEUTEL, JSON.stringify({ soort: prijs.soort, vast: prijs.vast, eigen: prijs.eigen, opslag: prijs.opslag, opslagStroom: prijs.opslagStroom }));
  } catch { /* privémodus: instellingen gelden dan alleen voor deze sessie */ }
}
const prijsInstellingen = () => ({ opslag: prijs.opslag, totaal: prijs.soort === 'totaal', vast: prijs.vast === 'cbs' ? 'cbs' : prijs.eigen });
const euroM3 = (v) => fmtM3Prijs(v);
const maandNaam = (m) => { const [j, mm] = m.split('-'); return `${MAANDEN[Number(mm) - 1]} ${j}`; };

// fix-11: naast de kale prijs ook de totaalprijs (opslag + energiebelasting + btw), ook als lijn in de grafiek.
function tekenActueel() {
  const dp = prijs.dagprijzen;
  if (!dp) {
    $('actueel-datum').textContent = 'Nog niet beschikbaar';
    $('actueel-prijs').textContent = '—';
    $('actueel-totaal').textContent = '';
    $('actueel-uitleg').textContent = 'De dagprijs wordt elke ochtend opgehaald bij het publiceren van de app.';
    $('actueel-bron').replaceChildren();
    $('legenda-dagprijs').hidden = true;
    d3.select('#grafiek-dagprijs').selectAll('*').remove();
    return;
  }
  const totaalVan = (d) => (prijs.tarieven
    ? d.prijs * BTW + prijs.opslag + ebTarief(prijs.tarieven, Number(d.datum.slice(0, 4))) : null);
  // fix-28: de lopende gasdag (06:00 tot 06:00) is vóór 06:00 nog die van gisteren.
  const vandaag = new Date(Date.now() - 6 * 3600 * 1000).toLocaleDateString('sv-SE', { timeZone: 'Europe/Amsterdam' });
  const eerder = dp.dagen.filter((d) => d.datum <= vandaag);
  const nu = (eerder.length ? eerder : dp.dagen)[(eerder.length ? eerder : dp.dagen).length - 1];
  const kaal = nu.prijs * BTW;
  const totaal = totaalVan(nu);
  const actueel = nu.datum === vandaag;
  $('actueel-datum').textContent = actueel
    ? `Gasdag ${datumNL(nu.datum)} (06:00 tot 06:00)`
    : `Laatst bekende prijs: gasdag ${datumNL(nu.datum)}. De prijs van vandaag is nog niet opgehaald.`;
  $('actueel-datum').classList.toggle('waarschuwing', !actueel);
  $('actueel-prijs').textContent = euroM3(kaal);
  $('actueel-totaal').textContent = totaal !== null ? `(${euroM3(totaal)} incl. opslag, energiebelasting en btw)` : '';
  let uitleg = `Het grote bedrag is de kale marktprijs incl. btw. Met ${euroM3(prijs.opslag).replace('/m³', '')} opslag: ${euroM3(kaal + prijs.opslag)}`;
  if (totaal !== null) uitleg += `; plus energiebelasting ${nu.datum.slice(0, 4)}: ${euroM3(totaal)}. Netbeheer en vaste leveringskosten zitten er niet in`;
  $('actueel-uitleg').textContent = `${uitleg}.`;
  const morgen = dp.dagen.find((d) => d.datum > nu.datum);
  const bron = $('actueel-bron');
  const morgenTekst = morgen ? `Morgen: ${euroM3(morgen.prijs * BTW)}${totaalVan(morgen) !== null ? ` (${euroM3(totaalVan(morgen))} totaal)` : ''}. ` : '';
  bron.replaceChildren(document.createTextNode(`${morgenTekst}Bron: `));
  if (dp.bronUrl) {
    const a = el('a', dp.bron); a.href = dp.bronUrl; a.target = '_blank'; a.rel = 'noopener noreferrer'; bron.append(a);
  } else bron.append(document.createTextNode(dp.bron));
  bron.append(document.createTextNode(dp.opgehaald ? `, opgehaald ${new Date(dp.opgehaald).toLocaleString('nl-NL', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Amsterdam' })}.` : '.'));
  if (dp.verouderd) bron.append(document.createTextNode(' Het ophalen van nieuwe prijzen is daarna mislukt; dit zijn de laatst bekende.'));
  const rijen = dp.dagen.map((d) => ({ sleutel: d.datum, kaal: d.prijs * BTW, totaal: totaalVan(d) }));
  const reeksen = [{ veld: 'kaal', label: 'Kale marktprijs', kleur: '--serie-3' }];
  if (totaal !== null) reeksen.unshift({ veld: 'totaal', label: 'Totaalprijs', kleur: '--serie-1' });
  $('legenda-dagprijs').hidden = totaal === null;
  prijsLijnen($('grafiek-dagprijs'), rijen, 'dag', reeksen, {
    hoogte: 190,
    aria: 'Gasprijs per dag, afgelopen weken: totaalprijs en kale marktprijs',
    tipRegels: (d) => [
      ...(d.totaal !== null ? [['Totaalprijs', euroM3(d.totaal)]] : []),
      ['Kale marktprijs', euroM3(d.kaal)],
    ],
  });
}

// fix-29: actuele stroomprijs. Kaal = marktprijs × btw; totaal = kaal + opslag + energiebelasting (alles incl. btw).
const euroKwh = (v) => `€ ${v.toLocaleString('nl-NL', { minimumFractionDigits: 3, maximumFractionDigits: 3 })}/kWh`;
function tekenStroomActueel() {
  const sp = prijs.stroomprijzen;
  if (!sp) {
    $('stroom-datum').textContent = 'Nog niet beschikbaar';
    $('stroom-prijs').textContent = '—';
    $('stroom-totaal').textContent = '';
    $('stroom-uitleg').textContent = 'De stroomprijzen per uur worden een paar keer per dag opgehaald bij het publiceren van de app.';
    $('stroom-bron').replaceChildren();
    $('legenda-stroomprijs').hidden = true;
    d3.select('#grafiek-stroomprijs').selectAll('*').remove();
    return;
  }
  const AMS = { timeZone: 'Europe/Amsterdam' };
  const dagVan = (d) => d.toLocaleDateString('sv-SE', AMS);
  const uurVan = (d) => Number(d.toLocaleString('nl-NL', { ...AMS, hour: 'numeric', hourCycle: 'h23' }));
  const totaalVan = (u) => (prijs.ebStroom ? u.prijs * BTW + prijs.opslagStroom + prijs.ebStroom(Number(dagVan(u.start).slice(0, 4))) : null);
  const nuMs = Date.now();
  const nu = sp.uren.find((u) => u.start.getTime() <= nuMs && nuMs < u.start.getTime() + 3600 * 1000);
  const laatste = nu || [...sp.uren].reverse().find((u) => u.start.getTime() <= nuMs) || sp.uren[sp.uren.length - 1];
  const kaal = laatste.prijs * BTW;
  const totaal = totaalVan(laatste);
  const uurTekst = (u) => `${uurVan(u.start)}:00 tot ${(uurVan(u.start) + 1) % 24}:00`;
  $('stroom-datum').textContent = nu
    ? `Nu, ${uurTekst(nu)} (${datumNL(dagVan(nu.start))})`
    : `Laatst bekende prijs: ${datumNL(dagVan(laatste.start))}, ${uurTekst(laatste)}. De prijs van dit uur is nog niet opgehaald.`;
  $('stroom-datum').classList.toggle('waarschuwing', !nu);
  $('stroom-prijs').textContent = euroKwh(kaal);
  $('stroom-totaal').textContent = totaal !== null ? `(${euroKwh(totaal)} incl. opslag, energiebelasting en btw)` : '';
  // vandaag: goedkoopste en duurste uur
  const vandaag = dagVan(new Date());
  const urenVandaag = sp.uren.filter((u) => dagVan(u.start) === vandaag);
  let uitleg = 'Het grote bedrag is de kale marktprijs incl. btw.';
  if (urenVandaag.length) {
    const min = urenVandaag.reduce((a, b) => (b.prijs < a.prijs ? b : a));
    const max = urenVandaag.reduce((a, b) => (b.prijs > a.prijs ? b : a));
    uitleg += ` Vandaag het goedkoopst om ${uurVan(min.start)}:00 (${euroKwh(min.prijs * BTW)}), het duurst om ${uurVan(max.start)}:00 (${euroKwh(max.prijs * BTW)}).`;
  }
  if (totaal !== null) uitleg += ` Energiebelasting ${dagVan(laatste.start).slice(0, 4)}: ${euroKwh(prijs.ebStroom(Number(dagVan(laatste.start).slice(0, 4))))}; netbeheer en vaste kosten zitten er niet in.`;
  $('stroom-uitleg').textContent = uitleg;
  const bron = $('stroom-bron');
  bron.replaceChildren(document.createTextNode('Bron: '));
  if (sp.bronUrl) {
    const a = el('a', sp.bron); a.href = sp.bronUrl; a.target = '_blank'; a.rel = 'noopener noreferrer'; bron.append(a);
  } else bron.append(document.createTextNode(sp.bron));
  bron.append(document.createTextNode(sp.opgehaald ? `, opgehaald ${new Date(sp.opgehaald).toLocaleString('nl-NL', { dateStyle: 'medium', timeStyle: 'short', ...AMS })}.` : '.'));
  if (sp.verouderd) bron.append(document.createTextNode(' Het ophalen van nieuwe prijzen is daarna mislukt; dit zijn de laatst bekende.'));
  // grafiek: vandaag en (als bekend) morgen, anders de laatste 24 uur die er zijn
  let toon = sp.uren.filter((u) => dagVan(u.start) >= vandaag);
  if (toon.length < 12) toon = sp.uren.slice(-24);
  const dagNaam = (d) => d.toLocaleDateString('nl-NL', { ...AMS, weekday: 'long', day: 'numeric', month: 'short' });
  const rijen = toon.map((u) => ({
    sleutel: u.start.toISOString(), uur: uurVan(u.start), dagLabel: dagNaam(u.start),
    waarde: u.prijs * BTW, totaal: totaalVan(u), nu: u === nu,
  }));
  $('legenda-stroomprijs').hidden = false;
  stroomUurStaven($('grafiek-stroomprijs'), rijen, {
    label: 'Stroomprijs per uur, vandaag en morgen: kale marktprijs incl. btw',
    tipRegels: (r) => [
      [`${r.dagLabel}, ${r.uur}:00 tot ${(r.uur + 1) % 24}:00`],
      ['Kale marktprijs', euroKwh(r.waarde)],
      ...(r.totaal !== null ? [['Totaalprijs', euroKwh(r.totaal)]] : []),
    ],
  });
}

async function tekenGasprijs() {
  if ($('paneel-gasprijs').hidden || typeof d3 === 'undefined') return;
  if (!prijs.tarieven && !prijs.fout) {
    try { prijs.tarieven = await laadTarieven(); } catch (f) { prijs.fout = f.message; }
  }
  if (prijs.dagprijzen === undefined) prijs.dagprijzen = await laadDagprijzen();
  if (prijs.stroomprijzen === undefined) prijs.stroomprijzen = await laadStroomprijzen();
  if (prijs.ebStroom === undefined) { try { prijs.ebStroom = await laadEbStroom(); } catch { prijs.ebStroom = null; } }
  if ($('paneel-gasprijs').hidden) return;
  tekenActueel();
  tekenStroomActueel();

  const dagen = naarWeergave('gas', staat.data.gas.rijen).filter((d) => d.euro !== null && d.euro !== undefined && d.m3 > 0);
  const metData = dagen.length > 0 && prijs.tarieven;
  $('prijs-geen-data').hidden = !!metData;
  $('prijs-met-data').hidden = !metData;
  if (prijs.fout) $('prijs-geen-data').querySelector('p').textContent = `Tarieven konden niet geladen worden: ${prijs.fout}`;
  if (!metData) return;

  const inst = prijsInstellingen();
  const jaren = [...new Set(dagen.map((d) => d.jaar))];
  if (prijs.jaar === null || (prijs.jaar !== '' && !jaren.includes(Number(prijs.jaar)))) prijs.jaar = standaardKernjaar(dagen) ?? '';
  if (prijs.periodeJaar === null) prijs.periodeJaar = '';
  vulSelect($('kies-prijsjaar'), [['', 'Alle jaren'], ...jaren.map((j) => [j, String(j)])], prijs.jaar);
  vulSelect($('kies-prijsperiodejaar'), [['', 'Alle jaren'], ...jaren.map((j) => [j, String(j)])], prijs.periodeJaar);

  // tegels
  const selTegels = prijs.jaar === '' ? dagen : dagen.filter((d) => d.jaar === Number(prijs.jaar));
  const [t] = prijsPerPeriode(selTegels, 'alles', prijs.tarieven, inst);
  $('prijs-jaar-titel').textContent = prijs.jaar === '' ? 'alle jaren' : String(prijs.jaar);
  const tegels = $('prijs-tegels');
  tegels.replaceChildren();
  if (t) {
    const verschilPct = ((t.jouw - t.vast) / t.vast) * 100;
    const voordeelTegel = tegel(t.voordeel >= 0 ? 'Voordeel dynamisch' : 'Nadeel dynamisch', fmt.euro(Math.abs(t.voordeel)), '', null, null,
      `over ${fmt.m3Heel(t.m3)} m³ en ${t.dagen} dagen`);
    voordeelTegel.querySelector('.big').classList.add(t.voordeel >= 0 ? 'goed' : 'slecht');
    tegels.append(
      tegel('Kale marktprijs', euroM3(t.kaal), '', null, null, 'gewogen naar je verbruik'),
      tegel('Jouw prijs', euroM3(t.jouw), '', verschilPct, true, 'ten opzichte van vast'),
      tegel('Vast tarief', euroM3(t.vast), '', null, null, prijs.vast === 'cbs' ? 'CBS-gemiddelde, gewogen' : 'eigen tarief'),
      voordeelTegel,
    );
  }
  $('prijs-uitleg').textContent = prijs.soort === 'totaal'
    ? 'Totaalprijs: leveringstarief plus energiebelasting van dat jaar (incl. btw), bij jouw prijs en bij het vaste tarief.'
    : 'Leveringstarief: zonder energiebelasting, netbeheer en vaste kosten.';

  // grafieken en tabel
  const selPeriode = prijs.periodeJaar === '' ? dagen : dagen.filter((d) => d.jaar === Number(prijs.periodeJaar));
  const rijen = prijsPerPeriode(selPeriode, prijs.periode, prijs.tarieven, inst);
  prijsLijnen($('grafiek-prijs'), rijen, prijs.periode, [
    { veld: 'jouw', label: 'Jouw prijs', kleur: '--serie-1' },
    { veld: 'vast', label: 'Vast tarief', kleur: '--serie-2', streep: true },
    { veld: 'kaal', label: 'Kale marktprijs', kleur: '--serie-3' },
  ], {
    aria: `Gasprijs per ${prijs.periode}: jouw prijs, vast tarief en kale marktprijs`,
    tipRegels: (d) => [['Jouw prijs', euroM3(d.jouw)], ['Vast tarief', euroM3(d.vast)], ['Kale marktprijs', euroM3(d.kaal)],
      [d.voordeel >= 0 ? 'Voordeel' : 'Nadeel', fmt.euro(Math.abs(d.voordeel))], ['Verbruik', `${fmt.m3(d.m3)} m³`]],
  });
  voordeelStaven($('grafiek-voordeel'), rijen, prijs.periode);

  const tbody = $('tabel-prijs').querySelector('tbody');
  tbody.replaceChildren();
  const MAX_RIJEN_TABEL = 400;
  const tonen = rijen.slice(-MAX_RIJEN_TABEL).reverse();
  for (const r of tonen) {
    const tr = el('tr');
    cel(tr, periodeLabel(r.sleutel, prijs.periode));
    cel(tr, String(r.dagen));
    cel(tr, fmt.m3Heel(r.m3));
    cel(tr, euroM3(r.kaal));
    cel(tr, euroM3(r.jouw));
    cel(tr, euroM3(r.vast));
    cel(tr, `${r.voordeel >= 0 ? '+' : '−'}${fmt.euro(Math.abs(r.voordeel))}`, r.voordeel >= 0 ? 'goed' : 'slecht');
    tbody.append(tr);
  }
  const noten = [];
  if (rijen.length > MAX_RIJEN_TABEL) noten.push(`De tabel toont de laatste ${MAX_RIJEN_TABEL} perioden.`);
  const laatsteDag = selPeriode[selPeriode.length - 1]?.datum.slice(0, 7);
  if (prijs.vast === 'cbs' && laatsteDag && laatsteDag > prijs.tarieven.cbsLaatste.maand) {
    noten.push(`CBS-cijfers zijn er tot en met ${maandNaam(prijs.tarieven.cbsLaatste.maand)}; voor latere maanden geldt dat tarief.`);
  }
  if (prijs.soort === 'totaal' && dagen.some((d) => d.jaar > prijs.tarieven.ebLaatste.jaar)) {
    noten.push(`Energiebelasting na ${prijs.tarieven.ebLaatste.jaar} is nog niet ingevuld; het tarief van ${prijs.tarieven.ebLaatste.jaar} wordt gebruikt.`);
  }
  if (selPeriode.some((d) => d.jaar === 2023)) noten.push('Het prijsplafond van 2023 zit niet in de vergelijking; het voordeel over 2023 is daardoor waarschijnlijk iets te hoog.');
  if (String(staat.data.gas.bron || '').startsWith('Voorbeelddata')) noten.push('Dit is voorbeelddata: de kosten zijn verzonnen.');
  $('prijs-voetnoot').textContent = noten.join(' ');
}

function koppelGasprijs() {
  laadPrijsInstellingen();
  $('kies-prijssoort').addEventListener('click', (e) => {
    const knop = e.target.closest('button[data-waarde]'); if (!knop) return;
    for (const b of $('kies-prijssoort').querySelectorAll('button')) {
      const aan = b === knop; b.classList.toggle('aan', aan); b.setAttribute('aria-pressed', String(aan));
    }
    prijs.soort = knop.dataset.waarde; bewaarPrijsInstellingen(); tekenGasprijs();
  });
  $('kies-prijsperiode').addEventListener('click', (e) => {
    const knop = e.target.closest('button[data-waarde]'); if (!knop) return;
    for (const b of $('kies-prijsperiode').querySelectorAll('button')) {
      const aan = b === knop; b.classList.toggle('aan', aan); b.setAttribute('aria-pressed', String(aan));
    }
    prijs.periode = knop.dataset.waarde; tekenGasprijs();
  });
  $('kies-vast').addEventListener('change', (e) => {
    prijs.vast = e.target.value; $('blok-eigen').hidden = prijs.vast !== 'eigen'; bewaarPrijsInstellingen(); tekenGasprijs();
  });
  const getalVeld = (id, sleutel, max) => $(id).addEventListener('change', (e) => {
    const v = Number(String(e.target.value).replace(',', '.'));
    if (Number.isFinite(v) && v >= 0 && v <= max) { prijs[sleutel] = v; bewaarPrijsInstellingen(); tekenGasprijs(); } else e.target.value = prijs[sleutel];
  });
  getalVeld('in-eigen-tarief', 'eigen', 5);
  getalVeld('in-opslag', 'opslag', 2);
  getalVeld('in-opslag-stroom', 'opslagStroom', 1);
  $('kies-prijsjaar').addEventListener('change', (e) => { prijs.jaar = e.target.value === '' ? '' : Number(e.target.value); tekenGasprijs(); });
  $('kies-prijsperiodejaar').addEventListener('change', (e) => { prijs.periodeJaar = e.target.value === '' ? '' : Number(e.target.value); tekenGasprijs(); });
}

// ---------- fix-14: tabblad Kosten (fix-15: contracten en netbeheer) ----------
const kostenStaat = { drager: 'samen', jaar: null, stroomTarieven: null, netbeheer: null, leveranciers: [], fout: null, bewerk: null, soort: 'dynamisch', exclBtw: false };
const adresKosten = () => schoneKosten(staat.adressen.find((a) => a.id === staat.adres)?.kosten);
const adresContracten = () => contractenVan(adresKosten(), prijs.opslag);
const datumKort = (d) => (d ? `${Number(d.slice(8, 10))} ${MAANDEN_KORT[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}` : '');
const MAANDEN_KORT = ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
const euroTarief = (v) => `€ ${nl4(v)}`;
const nl4 = (v) => Number(v).toLocaleString('nl-NL', { minimumFractionDigits: 2, maximumFractionDigits: 5 });
const nl2 = (v) => Number(v).toLocaleString('nl-NL', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const leesGetal = (v) => { const t = String(v ?? '').trim().replace(',', '.'); return t === '' ? null : Number(t); };

async function bewaarKosten(kosten, tekst = 'Opgeslagen.', meldId = 'melding-kosten') { // fix-41: meldId
  staat.adressen = staat.adressen.map((a) => (a.id === staat.adres ? { ...a, kosten: schoneKosten(kosten) } : a));
  try {
    await opslag.bewaarAdressen(staat.adressen);
    melding(meldId, tekst, 'ok');
  } catch (fout) { melding(meldId, `Opslaan mislukt: ${fout.message}`, 'fout'); }
  toonContracten();
  tekenKosten();
  tekenSimulatie(); // fix-17
}

let kostenFormVan = null; // adres waarvoor de formulieren gevuld zijn; niet opnieuw vullen tijdens het typen
function vulKostenForm(forceer = false) {
  if (!forceer && kostenFormVan === staat.adres) return;
  kostenFormVan = staat.adres;
  const k = adresKosten();
  for (const i of $('kosten-form').querySelectorAll('[data-veld]')) {
    if (i.type === 'checkbox') i.checked = Boolean(k[i.dataset.veld]);
    else i.value = k[i.dataset.veld];
  }
  $('kosten-adres').textContent = staat.adressen.length > 1 ? ` · ${adresNaam()}` : '';
  sluitContractForm();
  toonContracten();
  vulNetbeheer();
}

async function bewaarKostenForm() {
  const nieuw = {};
  for (const i of $('kosten-form').querySelectorAll('[data-veld]')) {
    nieuw[i.dataset.veld] = i.type === 'checkbox' ? i.checked : leesGetal(i.value);
  }
  await bewaarKosten({ ...adresKosten(), ...nieuw });
}

// --- contracten ---
function periodeTekst(c) {
  if (!c.van && !c.tot) return 'hele periode';
  if (!c.van) return `t/m ${datumKort(c.tot)}`;
  if (!c.tot) return `vanaf ${datumKort(c.van)}`;
  return `${datumKort(c.van)} t/m ${datumKort(c.tot)}`;
}

function toonContracten() {
  const lijst = $('contractlijst'); lijst.replaceChildren();
  const contracten = adresContracten();
  if (!contracten.length) lijst.append(el('li', 'Nog geen contracten. Voeg er een toe.', 'adres muted'));
  for (const c of contracten) {
    const li = el('li', null, 'adres');
    const kop = el('div', null, 'adres-kop');
    const tekst = el('div', null, 'adres-tekst');
    tekst.append(el('div', `${c.leverancier || 'Contract'} · ${c.soort === 'vast' ? 'vast' : 'dynamisch'}`, 'adres-titel'));
    // Zoals op het contract, met tussen haakjes incl. btw als het contract excl. btw is (21%).
    const metBtw = (v, dec) => (c.exclBtw ? ` (${dec(v * 1.21)} incl.)` : '');
    const tarief = (v) => `${euroTarief(v)}${metBtw(v, euroTarief)}`;
    const vastB = (v) => `€ ${nl2(v)}${metBtw(v, (x) => `€ ${nl2(x)}`)}`;
    const btwTekst = `${c.exclBtw ? 'excl.' : 'incl.'} btw${c.inclEb ? ', per m³/kWh incl. energiebelasting' : ''}`;
    const gas = c.soort === 'vast' ? `leveringstarief ${tarief(c.gasTarief)}/m³` : `marktprijs + inkoopvergoeding ${tarief(c.gasOpslag)}/m³`;
    const nb = (v) => (v === null ? 'netbeheer uit tabel' : `netbeheer ${vastB(v)}`);
    tekst.append(el('div', `${periodeTekst(c)} · bedragen ${btwTekst}`, 'muted klein'));
    tekst.append(el('div', `Gas: ${gas} · vaste leveringskosten ${vastB(c.gasVastrecht)} per ${c.vastPer} · ${nb(c.gasNetbeheer)}`, 'muted klein'));
    tekst.append(el('div', `Stroom: ${tarief(c.stroomTarief)}/kWh · vaste leveringskosten ${vastB(c.stroomVastrecht)} per ${c.vastPer} · ${nb(c.stroomNetbeheer)}`, 'muted klein'));
    if (c.gemigreerd) tekst.append(el('div', 'Overgenomen uit je eerdere instellingen. Vul leverancier en periode aan via Wijzig.', 'muted klein'));
    const knoppen = el('div', null, 'adres-knoppen');
    const wijzig = el('button', 'Wijzig', 'knop'); wijzig.type = 'button'; wijzig.dataset.contract = c.id; wijzig.dataset.doe = 'wijzig';
    const weg = el('button', 'Verwijder', 'knop'); weg.type = 'button'; weg.dataset.contract = c.id; weg.dataset.doe = 'verwijder';
    knoppen.append(wijzig, weg);
    kop.append(tekst, knoppen); li.append(kop);
    if (kostenStaat.bewerk === c.id) li.classList.add('gekozen');
    lijst.append(li);
  }
  $('knop-contract-nieuw').hidden = contracten.length >= MAX_CONTRACTEN || kostenStaat.bewerk !== null;
}

function zetSoort(soort) {
  kostenStaat.soort = soort;
  for (const b of $('kies-contractsoort').querySelectorAll('button')) {
    const aan = b.dataset.waarde === soort; b.classList.toggle('aan', aan); b.setAttribute('aria-pressed', String(aan));
  }
  for (const e of $('contract-form').querySelectorAll('[data-soort]')) e.hidden = e.dataset.soort !== soort;
}

function zetBtw(excl) {
  kostenStaat.exclBtw = excl;
  for (const b of $('kies-contractbtw').querySelectorAll('button')) {
    const aan = (b.dataset.waarde === 'excl') === excl; b.classList.toggle('aan', aan); b.setAttribute('aria-pressed', String(aan));
  }
}
function zetVastPer(per) {
  $('kies-vastper').value = per;
  for (const s of $('contract-form').querySelectorAll('.vast-per')) s.textContent = per;
}

function openContractForm(c) {
  const contracten = adresContracten();
  const nieuw = !c;
  if (nieuw) {
    const laatste = sorteerContracten(contracten).at(-1);
    let van = '';
    if (laatste?.tot) { const d = new Date(`${laatste.tot}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + 1); van = d.toISOString().slice(0, 10); }
    c = { id: '', leverancier: '', soort: 'dynamisch', van, tot: '', exclBtw: false, vastPer: 'maand', gasTarief: 0, gasOpslag: prijs.opslag, stroomTarief: 0.30, inclEb: false, gasVastrecht: 0, stroomVastrecht: 0, gasNetbeheer: null, stroomNetbeheer: null };
  }
  kostenStaat.bewerk = nieuw ? 'nieuw' : c.id;
  const f = $('contract-form');
  $('in-leverancier').value = c.leverancier;
  $('in-contract-van').value = c.van; $('in-contract-tot').value = c.tot;
  for (const i of f.querySelectorAll('[data-contract]')) { const v = c[i.dataset.contract]; i.value = v === null || v === undefined || (v === 0 && !i.dataset.leeg) ? '' : v; }
  $('in-incl-eb').checked = c.inclEb;
  zetSoort(c.soort); zetBtw(c.exclBtw); zetVastPer(c.vastPer);
  $('contract-hint').textContent = '';
  f.hidden = false;
  toonContracten();
  $('in-leverancier').focus();
}

function sluitContractForm() {
  kostenStaat.bewerk = null;
  $('contract-form').hidden = true;
  toonContracten();
}

function stelLeverancierVoor() {
  const naam = $('in-leverancier').value.trim().toLowerCase();
  const l = kostenStaat.leveranciers.find((x) => x.naam.toLowerCase() === naam);
  if (!l) { $('contract-hint').textContent = ''; return; }
  const veld = (n) => $('contract-form').querySelector(`[data-contract="${n}"]`);
  const ingevuld = [];
  if (kostenStaat.exclBtw || $('kies-vastper').value !== 'maand') {
    $('contract-hint').textContent = `Bekende vaste leveringskosten van ${l.naam} (jaarcontract, peildatum ${datumKort(l.peildatum)}): stroom € ${nl2(l.stroom)}, gas € ${nl2(l.gas)} per maand incl. btw. Controleer ze met je contract.`;
    return;
  }
  if (l.gas !== null && !leesGetal(veld('gasVastrecht').value)) { veld('gasVastrecht').value = l.gas; ingevuld.push('gas'); }
  if (l.stroom !== null && !leesGetal(veld('stroomVastrecht').value)) { veld('stroomVastrecht').value = l.stroom; ingevuld.push('stroom'); }
  $('contract-hint').textContent = `Bekende vaste leveringskosten van ${l.naam} (jaarcontract, peildatum ${datumKort(l.peildatum)}): stroom € ${nl2(l.stroom)}, gas € ${nl2(l.gas)} per maand incl. btw.`
    + (ingevuld.length ? ' Ingevuld als voorstel: controleer ze met je contract.' : ' Controleer ze met je contract.');
}

async function bewaarContract(e) {
  e.preventDefault();
  const f = $('contract-form');
  const ruw = {
    id: kostenStaat.bewerk === 'nieuw' ? `c${Date.now().toString(36)}` : kostenStaat.bewerk,
    leverancier: $('in-leverancier').value, soort: kostenStaat.soort,
    van: $('in-contract-van').value, tot: $('in-contract-tot').value, inclEb: $('in-incl-eb').checked,
    exclBtw: kostenStaat.exclBtw, vastPer: $('kies-vastper').value,
  };
  for (const i of f.querySelectorAll('[data-contract]')) {
    const v = leesGetal(i.value);
    if (v !== null && !(Number.isFinite(v) && v >= 0 && v <= Number(i.max))) { melding('melding-kosten', `Ongeldig bedrag bij "${i.closest('label').textContent.trim()}".`, 'fout'); i.focus(); return; }
    ruw[i.dataset.contract] = v ?? (i.dataset.leeg ? null : 0);
  }
  if (ruw.van && ruw.tot && ruw.tot < ruw.van) { melding('melding-kosten', 'De einddatum ligt vóór de begindatum.', 'fout'); return; }
  const c = schoonContract(ruw);
  if (!c) { melding('melding-kosten', 'Dit contract kon niet bewaard worden. Controleer de datums.', 'fout'); return; }
  const andere = adresContracten().filter((x) => x.id !== c.id).map(({ gemigreerd, ...x }) => x);
  const botsing = overlap([...andere, c]);
  if (botsing) {
    const [a, b] = botsing;
    melding('melding-kosten', `De periodes van "${a.leverancier || 'contract'}" (${periodeTekst(a)}) en "${b.leverancier || 'contract'}" (${periodeTekst(b)}) overlappen. Pas een begin- of einddatum aan.`, 'fout');
    return;
  }
  kostenStaat.bewerk = null; f.hidden = true;
  await bewaarKosten({ ...adresKosten(), contracten: sorteerContracten([...andere, c]) }, 'Contract opgeslagen.');
}

async function verwijderContract(id) {
  const c = adresContracten().find((x) => x.id === id);
  if (!c || !window.confirm(`Contract "${c.leverancier || 'zonder naam'}" (${periodeTekst(c)}) verwijderen?`)) return;
  const rest = adresContracten().filter((x) => x.id !== id).map(({ gemigreerd, ...x }) => x);
  await bewaarKosten({ ...adresKosten(), contracten: rest }, 'Contract verwijderd.');
}

// --- netbeheer ---
function kostenJaren() {
  const datums = [...staat.data.gas.rijen, ...staat.data.stroom.rijen].map((r) => r.datum).filter(Boolean);
  const nu = new Date().getFullYear();
  if (!datums.length) return [nu];
  const min = Number(datums.reduce((a, b) => (a < b ? a : b)).slice(0, 4));
  const max = Number(datums.reduce((a, b) => (a > b ? a : b)).slice(0, 4));
  const uit = []; for (let j = max; j >= min; j--) uit.push(j);
  return uit;
}

function vulNetbeheer() {
  const k = adresKosten();
  const nb = k.netbeheer || { stroom: '', gas: '', eigen: {} };
  const opties = [['', 'Kies…'], ...NETBEHEERDERS];
  vulSelect($('kies-nb-stroom'), opties, nb.stroom);
  vulSelect($('kies-nb-gas'), opties, nb.gas);
  const tbody = $('tabel-netbeheer').querySelector('tbody'); tbody.replaceChildren();
  for (const jaar of kostenJaren()) {
    const tr = el('tr'); cel(tr, String(jaar));
    for (const drager of ['stroom', 'gas']) {
      const td = el('td');
      const tabel = netbeheerPerMaand({ ...k, netbeheer: { ...nb, eigen: {} }, gasNetbeheer: 0, stroomNetbeheer: 0 }, kostenStaat.netbeheer, drager, jaar);
      const i = document.createElement('input');
      i.type = 'number'; i.step = '0.01'; i.min = '0'; i.max = '200'; i.dataset.jaar = String(jaar); i.dataset.drager = drager;
      i.setAttribute('aria-label', `Netbeheer ${drager} ${jaar}, eigen bedrag per maand`);
      const eigen = nb.eigen[String(jaar)]?.[drager];
      if (eigen !== null && eigen !== undefined) i.value = eigen;
      i.placeholder = tabel.bron === 'tabel' ? nl2(tabel.bedrag) : 'onbekend';
      td.append(i);
      td.append(el('span', tabel.bron === 'tabel' ? ' tabel' : (nb[drager] ? ' niet in tabel' : ''), 'muted klein'));
      tr.append(td);
    }
    tbody.append(tr);
  }
}

async function bewaarNetbeheer(wijziging) {
  const k = adresKosten();
  const nb = { ...(k.netbeheer || { stroom: '', gas: '', eigen: {} }), ...wijziging };
  await bewaarKosten({ ...k, netbeheer: nb });
}

async function tekenKosten() {
  if ($('paneel-kosten').hidden || typeof d3 === 'undefined') return;
  if (!prijs.tarieven && !prijs.fout) { try { prijs.tarieven = await laadTarieven(); } catch (f) { prijs.fout = f.message; } }
  if (!kostenStaat.stroomTarieven && !kostenStaat.fout) {
    try {
      [kostenStaat.stroomTarieven, kostenStaat.netbeheer, kostenStaat.leveranciers] = await Promise.all([laadStroomTarieven(), laadNetbeheer(), laadLeveranciers()]);
      $('lijst-leveranciers').replaceChildren(...kostenStaat.leveranciers.map((l) => { const o = document.createElement('option'); o.value = l.naam; return o; }));
      kostenFormVan = null;
    } catch (f) { kostenStaat.fout = f.message; }
  }
  if ($('paneel-kosten').hidden) return;
  vulKostenForm();
  const gas = naarWeergave('gas', staat.data.gas.rijen);
  const stroom = staat.data.stroom.rijen;
  const heeft = { gas: gas.length > 0, stroom: stroom.length > 0 };
  const ok = (heeft.gas || heeft.stroom) && prijs.tarieven && kostenStaat.stroomTarieven;
  $('kosten-geen-data').hidden = Boolean(ok);
  $('kosten-met-data').hidden = !ok;
  if (prijs.fout || kostenStaat.fout) $('kosten-geen-data').querySelector('p').textContent = `Tarieven konden niet geladen worden: ${prijs.fout || kostenStaat.fout}`;
  if (!ok) return;

  // drager: alleen keuzes met data
  if (!heeft[kostenStaat.drager] && kostenStaat.drager !== 'samen') kostenStaat.drager = 'samen';
  for (const b of $('kies-kostendrager').querySelectorAll('button')) {
    const w = b.dataset.waarde;
    const aan = w === kostenStaat.drager; b.classList.toggle('aan', aan); b.setAttribute('aria-pressed', String(aan));
  }
  $('kies-kostendrager').hidden = !(heeft.gas && heeft.stroom);

  const k = adresKosten();
  const contracten = adresContracten();
  const alle = kostenPerMaand({ gas, stroom }, { gas: prijs.tarieven, stroom: kostenStaat.stroomTarieven, netbeheer: kostenStaat.netbeheer },
    { kosten: k, contracten, vastGas: prijs.vast === 'cbs' ? 'cbs' : prijs.eigen }, kostenStaat.drager);
  const jaren = [...new Set(alle.map((r) => Number(r.maand.slice(0, 4))))];
  if (kostenStaat.jaar === null || (kostenStaat.jaar !== '' && !jaren.includes(kostenStaat.jaar))) kostenStaat.jaar = jaren[jaren.length - 1] ?? '';
  vulSelect($('kies-kostenjaar'), [...jaren.map((j) => [j, String(j)]), ['', 'Alle jaren']], kostenStaat.jaar);
  const rijen = kostenStaat.jaar === '' ? alle : alle.filter((r) => r.maand.startsWith(String(kostenStaat.jaar)));

  // welke onderdelen komen voor
  const gebruikt = ONDERDELEN.filter((o) => rijen.some((r) => Math.abs(r[o.veld]) >= 0.005));
  kostenStaven($('grafiek-kosten'), rijen, gebruikt);
  const legenda = $('legenda-kosten');
  legenda.replaceChildren(...gebruikt.map((o) => {
    const sp = el('span'); sp.append(el('i', null, `sw sw-k${o.nr}`), document.createTextNode(o.label)); return sp;
  }));
  const lv = el('span'); lv.append(el('i', null, 'sw sw-vast'), document.createTextNode('Totaal bij vast tarief')); legenda.append(lv);

  // tegels
  const som = (veld) => rijen.reduce((a, r) => a + r[veld], 0);
  const totaal = som('totaal'); const vast = som('vastTotaal'); const verschil = vast - totaal;
  const periode = kostenStaat.jaar === '' ? 'alle jaren' : String(kostenStaat.jaar);
  const tegels = $('kosten-tegels'); tegels.replaceChildren();
  const vt = tegel(verschil >= 0 ? 'Goedkoper dan vast tarief' : 'Duurder dan vast tarief', fmt.euro(Math.abs(verschil)), '', null, null, 'met je eigen contracten');
  vt.querySelector('.big').classList.add(verschil >= 0 ? 'goed' : 'slecht');
  tegels.append(
    tegel(`Totale kosten ${periode}`, fmt.euro(totaal), '', null, null, `${rijen.length} ${rijen.length === 1 ? 'maand' : 'maanden'}, incl. btw`),
    tegel('Bij vast tarief', fmt.euro(vast), '', null, null, prijs.vast === 'cbs' ? 'gas: CBS-gemiddelde' : 'gas: eigen vast tarief'),
    vt,
    tegel('Gemiddeld per maand', fmt.euro(rijen.length ? totaal / rijen.length : null), '', null, null, 'incl. btw'),
  );
  const deelTekst = gebruikt.filter((o) => o.veld !== 'vermindering').map((o) => `${o.kort.toLowerCase()} ${fmt.euro(som(o.veld))}`).join(', ');
  $('kosten-samenvatting').textContent = `Opbouw ${periode}: ${deelTekst}${gebruikt.some((o) => o.veld === 'vermindering') ? `, vermindering ${fmt.euro(som('vermindering'))}` : ''}.`;

  // tabel
  const tbody = $('tabel-kosten').querySelector('tbody'); tbody.replaceChildren();
  for (const r of [...rijen].reverse()) {
    const tr = el('tr', null, r.volledig ? '' : 'onvolledig');
    cel(tr, `${periodeLabel(r.maand, 'maand')}${r.volledig ? '' : ` (${r.dagen} d)`}`);
    for (const v of ['verbruik', 'opslag', 'eb', 'vastrecht', 'netbeheer', 'vermindering', 'btw']) cel(tr, fmt.euro(r[v]));
    cel(tr, fmt.euro(r.totaal), 'totaal');
    cel(tr, fmt.euro(r.vastTotaal));
    cel(tr, `${r.verschil >= 0 ? '+' : '−'}${fmt.euro(Math.abs(r.verschil))}`, r.verschil >= 0 ? 'goed' : 'slecht');
    tbody.append(tr);
  }

  // noten
  const noten = [];
  const zonder = rijen.reduce((a, r) => a + r.gasZonderKosten, 0);
  if (zonder > 0) noten.push(`${fmt.m3Heel(zonder)} m³ gas heeft geen marktprijs (bijvoorbeeld uit meterstanden); bij een dynamisch contract tellen daarvoor alleen energiebelasting en vaste kosten mee.`);
  const zonderContract = rijen.filter((r) => r.dagenZonderContract > 0).map((r) => periodeLabel(r.maand, 'maand'));
  if (zonderContract.length) noten.push(`Geen contract voor een deel van ${zonderContract.slice(0, 3).join(', ')}${zonderContract.length > 3 ? ` en ${zonderContract.length - 3} andere maanden` : ''}: daar tellen geen leveringskosten mee.`);
  const onbekend = [...new Set(rijen.flatMap((r) => r.netbeheerOnbekend))];
  if (onbekend.length) noten.push(`Netbeheerkosten onbekend voor ${onbekend.join(', ')}: kies je netbeheerder of vul een bedrag in onder "Contracten en vaste kosten".`);
  if (kostenStaat.drager !== 'gas' && heeft.stroom) noten.push('Stroom: teruglevering wordt per dag verrekend (saldering).');
  if (contracten.some((c) => c.gemigreerd)) noten.push('Je eerdere tarieven staan nu als één contract zonder periode; vul leverancier en periode aan.');
  noten.push('De btw is 21%, behalve juli t/m december 2022 (9%).');
  $('kosten-noot').textContent = noten.join(' ');
  if (onbekend.length || !contracten.length) $('kosten-instellingen').open = true;
}

function koppelKosten() {
  $('kies-kostendrager').addEventListener('click', (e) => {
    const knop = e.target.closest('button[data-waarde]'); if (!knop) return;
    kostenStaat.drager = knop.dataset.waarde; tekenKosten();
  });
  $('kies-kostenjaar').addEventListener('change', (e) => { kostenStaat.jaar = e.target.value === '' ? '' : Number(e.target.value); tekenKosten(); });
  $('kosten-form').addEventListener('change', bewaarKostenForm);
  $('kosten-form').addEventListener('submit', (e) => e.preventDefault());
  // fix-15: contracten
  $('knop-contract-nieuw').addEventListener('click', () => openContractForm(null));
  $('knop-contract-annuleer').addEventListener('click', sluitContractForm);
  $('contract-form').addEventListener('submit', bewaarContract);
  $('kies-contractsoort').addEventListener('click', (e) => { const b = e.target.closest('button[data-waarde]'); if (b) zetSoort(b.dataset.waarde); });
  $('kies-contractbtw').addEventListener('click', (e) => { const b = e.target.closest('button[data-waarde]'); if (b) zetBtw(b.dataset.waarde === 'excl'); });
  $('kies-vastper').addEventListener('change', (e) => zetVastPer(e.target.value));
  $('in-leverancier').addEventListener('change', stelLeverancierVoor);
  $('contractlijst').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-contract]'); if (!b) return;
    if (b.dataset.doe === 'verwijder') verwijderContract(b.dataset.contract);
    else openContractForm(adresContracten().find((c) => c.id === b.dataset.contract));
  });
  // fix-15: netbeheer
  $('netbeheer-form').addEventListener('submit', (e) => e.preventDefault());
  for (const d of ['stroom', 'gas']) {
    $(`kies-nb-${d}`).addEventListener('change', async (e) => { await bewaarNetbeheer({ [d]: e.target.value }); vulNetbeheer(); });
  }
  $('tabel-netbeheer').addEventListener('change', async (e) => {
    const i = e.target.closest('input[data-jaar]'); if (!i) return;
    const v = leesGetal(i.value);
    if (v !== null && !(Number.isFinite(v) && v >= 0 && v <= 200)) { melding('melding-kosten', 'Vul een bedrag tussen 0 en 200 in, of laat het leeg.', 'fout'); return; }
    const nb = adresKosten().netbeheer || { eigen: {} };
    const eigen = { ...nb.eigen, [i.dataset.jaar]: { ...(nb.eigen[i.dataset.jaar] || { stroom: null, gas: null }), [i.dataset.drager]: v } };
    await bewaarNetbeheer({ eigen });
  });
}


// ---------- fix-17: tabblad Simulatie ----------
const SIM_SLEUTEL = 'mijnenergie.simulatie'; // alleen instellingen, geen verbruiksdata
const simStaat = { inst: schoneSimulatie(null), periode: 'laatste12', types: [], offerte: schoneOfferte(null) }; // fix-23: offerte
function laadSimInstellingen() {
  try {
    const p = JSON.parse(localStorage.getItem(SIM_SLEUTEL) || '{}');
    simStaat.inst = schoneSimulatie(p);
    if (typeof p.periode === 'string' && /^(laatste12|20\d{2})$/.test(p.periode)) simStaat.periode = p.periode;
    simStaat.types = schoneTypes(p.types);
    simStaat.offerte = schoneOfferte(p.offerte); // fix-23
  } catch { /* standaardwaarden */ }
}
function bewaarSimInstellingen() {
  try { localStorage.setItem(SIM_SLEUTEL, JSON.stringify({ ...simStaat.inst, periode: simStaat.periode, types: simStaat.types, offerte: simStaat.offerte })); } catch { /* niet erg */ }
}
const jarenTekst = (j) => (j === null ? 'niet' : j < 1 ? 'binnen een jaar' : `${fmt.jaren(j)} jaar`);

async function tekenSimulatie() {
  if ($('paneel-simulatie').hidden || typeof d3 === 'undefined') return;
  // fix-18: keuze tussen warmtepomp en zonnepanelen
  for (const b of $('kies-simsoort').querySelectorAll('button')) {
    const aan = b.dataset.waarde === zonStaat.soort; b.classList.toggle('aan', aan); b.setAttribute('aria-pressed', String(aan));
  }
  $('sim-wp').hidden = zonStaat.soort === 'zon';
  $('sim-zon').hidden = zonStaat.soort !== 'zon';
  if (zonStaat.soort === 'zon') { tekenZon(); return; }
  if (!prijs.tarieven && !prijs.fout) { try { prijs.tarieven = await laadTarieven(); } catch (f) { prijs.fout = f.message; } }
  if (!kostenStaat.stroomTarieven && !kostenStaat.fout) {
    try { [kostenStaat.stroomTarieven, kostenStaat.netbeheer] = await Promise.all([laadStroomTarieven(), laadNetbeheer()]); } catch (f) { kostenStaat.fout = f.message; }
  }
  if ($('paneel-simulatie').hidden) return;
  const gas = naarWeergave('gas', staat.data.gas.rijen);
  const ok = gas.length > 0 && prijs.tarieven && kostenStaat.stroomTarieven;
  $('sim-geen-data').hidden = Boolean(ok);
  $('sim-met-data').hidden = !ok;
  if (prijs.fout || kostenStaat.fout) $('sim-geen-data').querySelector('p').textContent = `Tarieven konden niet geladen worden: ${prijs.fout || kostenStaat.fout}`;
  if (!ok) return;

  const inst = simStaat.inst;
  for (const id of ['kies-basisvan', 'kies-basistot']) if (!$(id).options.length) vulSelect($(id), MAANDEN.map((m, i) => [i + 1, m]), 1);
  for (const i of $('sim-form').querySelectorAll('[data-sim]')) if (document.activeElement !== i) i.value = inst[i.dataset.sim] ?? '';
  const periodes = referentiePeriodes(gas);
  if (!periodes.some((p) => p.sleutel === simStaat.periode)) simStaat.periode = 'laatste12';
  vulSelect($('kies-simperiode'), periodes.map((p) => [p.sleutel, p.label]), simStaat.periode);
  const periode = periodes.find((p) => p.sleutel === simStaat.periode);
  for (const l of $('sim-form').querySelectorAll('[data-via]')) l.hidden = l.dataset.via !== inst.stroomVia || (l.dataset.soort !== undefined && l.dataset.soort !== inst.aanvoerSoort); // fix-25

  const reken = (sim) => simuleer({ gas, stroom: staat.data.stroom.rijen }, periode,
    { gas: prijs.tarieven, stroom: kostenStaat.stroomTarieven, netbeheer: kostenStaat.netbeheer },
    { kosten: adresKosten(), contracten: adresContracten(), vastGas: prijs.vast === 'cbs' ? 'cbs' : prijs.eigen }, sim);
  const res = reken(inst);
  const perKwh = res.perKwh;

  const nl3 = (v) => fmt.eff(v);
  $('sim-kwh-uitleg').textContent = (inst.stroomVia === 'kwh'
    ? `${fmt.m3Heel(inst.kwhJaar)} kWh per jaar is ${nl3(perKwh)} kWh per bespaarde m³ gas${res.scopEffectief ? ` (komt overeen met SCOP ${fmt.jaren(res.scopEffectief)})` : ''}. `
    : `Per bespaarde m³ gas gebruikt de warmtepomp ${nl3(perKwh)} kWh stroom (9,77 kWh × ${inst.rendement}% ÷ SCOP ${fmt.jaren(inst.stroomVia === 'aanvoer' ? res.scopEffectief : effectieveScop(inst))}${inst.stroomVia === 'aanvoer' ? ', gemiddeld over je stookdagen' : ''}). `)
    + (res.gemStroomPrijs === null ? '' : inst.stroomPrijs !== null ? `Stroomprijs: € ${nl3(inst.stroomPrijs)} per kWh (eigen waarde).`
      : `Stroomprijs uit je contracten: gemiddeld € ${nl3(res.gemStroomPrijs)} per kWh (leveringstarief + energiebelasting + btw).`);
  // fix-24: uitleg aanvoertemperatuur
  if (inst.stroomVia === 'aanvoer') {
    // fix-25: seizoensgemiddelde uit de COP per dag; vergelijk met een vaste aanvoer van 55 °C
    const r55 = inst.aanvoerSoort === 'vast' && inst.aanvoer >= 55 ? null : reken(schoneSimulatie({ ...inst, aanvoerSoort: 'vast', aanvoer: 55 }));
    const meer = r55 && res.jaar.extraKwh > 0 ? Math.round(100 * (r55.jaar.extraKwh / res.jaar.extraKwh - 1)) : null;
    const zonderTemp = res.dagenMetTemp < res.dagen;
    $('sim-aanvoer-uitleg').textContent = (inst.aanvoerSoort === 'weer'
      ? `Met deze stooklijn is de aanvoer gemiddeld ${res.gemAanvoer === null ? '—' : Math.round(res.gemAanvoer)} °C (gewogen naar je stookgas). `
      : `Aanvoer vast op ${inst.aanvoer} °C. `)
      + `Over je stookdagen komt de SCOP uit op ${fmt.jaren(res.scopEffectief)}: op koude dagen is de COP lager, op zachte dagen hoger. `
      + (meer !== null ? `Bij een vaste aanvoer van 55 °C zou de warmtepomp ${meer}% meer stroom gebruiken. ` : '')
      + (zonderTemp ? `${res.dagen - res.dagenMetTemp} dagen hebben geen buitentemperatuur; daar rekent de app met ${T_REF} °C. ` : '')
      + 'De SCOP bij 35 en 55 °C staat op het datablad.';
  }
  const b = res.basis;
  const maandNaam = (n) => MAANDEN[n - 1];
  $('sim-basis-uitleg').textContent = !b ? `Te weinig gasdata in ${maandNaam(inst.basisVan)} t/m ${maandNaam(inst.basisTot)}; vul een eigen waarde in. Nu telt al je gas als stookgas.`
    : `${b.bron === 'eigen' ? 'Eigen waarde' : `Gemiddeld in ${maandNaam(inst.basisVan)} t/m ${maandNaam(inst.basisTot)}${b.bron === 'alles' ? ' (alle jaren)' : ''}`}: ${fmt.m3(b.m3)} m³ per dag, ongeveer ${fmt.m3Heel(b.m3 * 365)} m³ per jaar. `
      + `Stookgas: ${fmt.m3Heel(res.stookM3)} m³ per jaar (${res.jaar.m3Nu > 0 ? Math.round(100 * res.stookM3 / res.jaar.m3Nu) : 0}% van je gas).`;

  // tegels (per jaar)
  const j = res.jaar;
  const tegels = $('sim-tegels'); tegels.replaceChildren();
  const besp = tegel(res.jaarBesparing >= 0 ? 'Besparing per jaar' : 'Extra kosten per jaar', fmt.euro(Math.abs(res.jaarBesparing)), '', null, null,
    j.nu > 0 ? `${fmt.pct(-100 * res.jaarBesparing / j.nu).replace(/^[+−-]/, '')} ${res.jaarBesparing >= 0 ? 'minder' : 'meer'} dan nu` : '');
  besp.querySelector('.big').classList.add(res.jaarBesparing >= 0 ? 'goed' : 'slecht');
  const tv = tegel('Terugverdientijd', res.terugverdientijd === null ? '—' : fmt.jaren(res.terugverdientijd), res.terugverdientijd === null ? '' : 'jaar', null, null,
    `investering ${fmt.euro(res.netto)} na subsidie`);
  tegels.append(
    tegel('Energiekosten nu', fmt.euro(j.nu), '', null, null, `per jaar, gas en stroom, incl. btw`),
    tegel('Met hybride warmtepomp', fmt.euro(j.nieuw), '', null, null, `${fmt.m3Heel(j.m3Nu - j.m3Nieuw)} m³ gas minder, ${fmt.m3Heel(j.extraKwh)} kWh stroom meer`),
    besp, tv,
  );
  const deel = res.factor > 1.02 ? ` De periode heeft ${res.dagen} dagen met gasdata; bedragen per jaar zijn daarnaar omgerekend.` : '';
  $('sim-samenvatting').textContent = `Gas: ${fmt.euro(j.gasNu)} → ${fmt.euro(j.gasNieuw)} per jaar. Extra stroom: ${fmt.euro(j.extraStroom)} per jaar. `
    + (res.terugverdientijd === null ? 'Met deze instellingen verdien je de investering niet terug.' : `Je verdient de investering terug in ${jarenTekst(res.terugverdientijd)}.`) + deel;

  tekenTypes(reken, res);
  tekenOfferte(reken, res, gas, periode); // fix-23
  simulatieStaven($('grafiek-sim'), res.rijen);
  const horizon = Math.min(30, Math.max(15, Math.ceil((res.terugverdientijd ?? 12) + 3)));
  terugverdienGrafiek($('grafiek-terugverdien'), terugverdienLijn(res, horizon), res.terugverdientijd);

  const tbody = $('tabel-sim').querySelector('tbody'); tbody.replaceChildren();
  for (const r of [...res.rijen].reverse()) {
    const tr = el('tr');
    cel(tr, periodeLabel(r.maand, 'maand'));
    cel(tr, fmt.m3Heel(r.m3Nu)); cel(tr, fmt.m3Heel(r.m3Nieuw)); cel(tr, fmt.m3Heel(r.extraKwh));
    cel(tr, fmt.euro(r.nu)); cel(tr, fmt.euro(r.nieuw), 'totaal');
    cel(tr, `${r.verschil >= 0 ? '−' : '+'}${fmt.euro(Math.abs(r.verschil))}`, r.verschil >= 0 ? 'goed' : 'slecht');
    tbody.append(tr);
  }

  const noten = [];
  noten.push(`De besparing van ${inst.besparing}% geldt alleen voor gas voor verwarming; warm water en koken blijven op gas (een hybride warmtepomp maakt geen tapwater). Gangbaar is 60 tot 80% van de verwarming.`);
  noten.push('De vaste kosten en netbeheer voor gas blijven, want de cv-ketel blijft.');
  if (!res.heeftStroom) noten.push('Er is geen stroomverbruik ingeladen voor deze periode; "nu" bevat dus alleen gas.');
  if (res.zonderStroomContract) noten.push('Op dagen zonder contract is voor de extra stroom het vaste vergelijkingstarief uit Kosten gebruikt.');
  if (res.gasZonderKosten > 0) noten.push(`${fmt.m3Heel(res.gasZonderKosten)} m³ gas heeft geen marktprijs (meterstanden); daarover telt alleen de besparing op energiebelasting, dus de besparing is daar te laag.`);
  noten.push('Prijzen van de gekozen periode gelden voor alle jaren; prijsstijgingen en de afschaffing van de salderingsregeling (2027) zitten er niet in.');
  if (String(staat.data.gas.bron || '').startsWith('Voorbeelddata')) noten.push('Dit is voorbeelddata: de bedragen zijn verzonnen.');
  $('sim-noot').textContent = noten.join(' ');
}

// fix-23: offerte naast de simulatie met eigen verbruik en prijzen.
let laatsteOfferteToets = null;
function tekenOfferte(reken, resNu, gas, periode) {
  const o = simStaat.offerte;
  for (const i of $('offerte-form').querySelectorAll('[data-off]')) if (document.activeElement !== i) i.value = o[i.dataset.off] ?? '';
  const ingevuld = offerteIngevuld(o);
  $('offerte-uitkomst').hidden = !ingevuld;
  laatsteOfferteToets = null;
  if (!ingevuld) return;
  const dekking = maxDekking(gas, periode, resNu.basis ? resNu.basis.m3 : 0, simStaat.inst.rendement, o.vermogen);
  const t = toetsOfferte(o, simStaat.inst, reken, resNu, dekking);
  laatsteOfferteToets = t;
  const A = t.offerte; const B = t.eigen;
  const eu = (v) => `${v < 0 ? '−' : ''}${fmt.euro(Math.abs(v))}`;
  const tvt = (r) => (r.terugverdientijd === null ? 'niet terug' : r.terugverdientijd > 50 ? 'meer dan 50 jaar' : `${fmt.jaren(r.terugverdientijd)} jaar`); // fix-24: geen absurde getallen
  const nvt = { tekst: 'niet genoemd', klasse: 'niet' };
  const tbody = $('tabel-offerte').querySelector('tbody'); tbody.replaceChildren();
  let infoNr = 0;
  const rij = (label, claim, a, b, uitleg) => {
    const tr = el('tr'); const td = el('td', label); tr.append(td);
    for (const [v, k] of [[claim], [a], [b, 'totaal']]) {
      if (v && typeof v === 'object') {
        const c = el('td', v.tekst, [v.klasse, k].filter(Boolean).join(' '));
        if (v.sub) { c.append(el('br')); c.append(el('small', v.sub, 'prijs-sub')); } // fix-27: prijs per eenheid
        tr.append(c);
      } else cel(tr, v ?? '—', k);
    }
    tbody.append(tr);
    if (uitleg) { // fix-26: info-knop; de uitleg klapt open in een rij eronder
      const id = `offerte-info-${++infoNr}`;
      const knop = el('button', 'i', 'info-knop'); knop.type = 'button';
      knop.setAttribute('aria-expanded', 'false'); knop.setAttribute('aria-controls', id); knop.setAttribute('aria-label', `Uitleg ${label}`);
      const ir = el('tr', null, 'info-rij'); ir.id = id; ir.hidden = true;
      const it = el('td', uitleg, 'info-tekst'); it.colSpan = 4; ir.append(it);
      knop.addEventListener('click', () => { const open = ir.hidden; ir.hidden = !open; knop.setAttribute('aria-expanded', String(open)); });
      td.append(knop); tbody.append(ir);
    }
  };
  const oe = offerteEuros(o, simStaat.inst.rendement); // fix-26
  const nietIn = (wat) => ({ tekst: `geen ${wat} in offerte`, klasse: 'niet' });
  const pctStook = (m3) => (resNu.stookM3 > 0 ? ` (${Math.round(100 * m3 / resNu.stookM3)}%)` : '');
  const m3Min = (r) => r.jaar.m3Nu - r.jaar.m3Nieuw;
  rij('Gasverbruik nu (m³)', o.gasNu === null ? nvt : fmt.m3Heel(o.gasNu), A ? fmt.m3Heel(A.jaar.m3Nu) : '—', fmt.m3Heel(B.jaar.m3Nu));
  rij('Minder gas (m³, % van stookgas)', o.m3Claim === null ? nvt : `${fmt.m3Heel(o.m3Claim)}${pctStook(o.m3Claim)}`,
    A ? `${fmt.m3Heel(m3Min(A))}${pctStook(m3Min(A))}` : '—', `${fmt.m3Heel(m3Min(B))}${pctStook(m3Min(B))}`);
  rij('Extra stroom (kWh)', o.kwhClaim !== null ? fmt.m3Heel(o.kwhClaim) : o.scopClaim !== null ? `SCOP ${fmt.jaren(o.scopClaim)}` : nvt,
    A ? fmt.m3Heel(A.jaar.extraKwh) : '—', fmt.m3Heel(B.jaar.extraKwh));
  // fix-27: prijs per eenheid onder het bedrag
  const p2 = (v) => `€ ${v.toLocaleString('nl-NL', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const gasCel = (r) => { const m3 = m3Min(r); const e = r.jaar.gasNu - r.jaar.gasNieuw; return { tekst: eu(e), sub: m3 > 0 ? `${p2(e / m3)} per m³` : '' }; };
  const stroomCel = (r) => ({ tekst: eu(r.jaar.extraStroom), sub: r.jaar.extraKwh > 0 ? `${p2(r.jaar.extraStroom / r.jaar.extraKwh)} per kWh` : '' });
  rij('Minder gaskosten (€)', oe.gasEuro !== null ? { tekst: eu(oe.gasEuro), sub: `${p2(o.gasprijsClaim)} per m³` } : nietIn('gasprijs'), A ? gasCel(A) : '—', gasCel(B),
    'Wat je per jaar minder aan gas betaalt omdat de warmtepomp een deel van de verwarming overneemt: de bespaarde m³ × de prijs per m³ (leveringsprijs, energiebelasting en btw). De vaste kosten en netbeheer voor gas blijven, want de ketel blijft. In de offertekolom alleen als je de gasprijs uit de offerte invult.');
  rij('Extra stroomkosten (€)', oe.stroomEuro !== null ? { tekst: eu(oe.stroomEuro), sub: `${p2(o.stroomprijsClaim)} per kWh` } : nietIn(oe.kwh === null ? 'stroomverbruik' : 'stroomprijs'), A ? stroomCel(A) : '—', stroomCel(B),
    'Wat de warmtepomp per jaar aan stroom kost: de extra kWh × de prijs per kWh (alles inbegrepen). Dit gaat van de lagere gaskosten af. In de offertekolom alleen als de offerte het stroomverbruik (of de SCOP) en de stroomprijs noemt.');
  rij('Onderhoud (€)', o.onderhoud === null ? nvt : eu(o.onderhoud), A ? eu(A.jaarBesparing - A.perJaar) : '—', eu(B.jaarBesparing - B.perJaar));
  rij('Besparing per jaar (€)', o.euroClaim === null ? nvt : eu(o.euroClaim), A ? eu(A.perJaar) : '—', eu(B.perJaar),
    'Minder gaskosten − extra stroomkosten − onderhoud. In de offertekolom staat het bedrag dat de offerte noemt; of de offerte daar de stroom en het onderhoud al vanaf heeft gehaald, zie je bij Controles.');
  rij('Investering na subsidie', o.prijs === null ? nvt : eu(Math.max(0, o.prijs - (o.subsidie ?? 0))), A ? eu(A.netto) : '—', eu(B.netto));
  rij('Terugverdientijd', o.tvtClaim === null ? nvt : `${fmt.jaren(o.tvtClaim)} jaar`, A ? tvt(A) : '—', tvt(B));
  const ul = $('offerte-checks'); ul.replaceChildren();
  for (const c of t.checks) ul.append(el('li', c.tekst, c.soort));
  if (!A) ul.append(el('li', 'Vul in hoeveel m³ gas de offerte belooft te besparen; dan rekent de app de offerte door met jouw prijzen.', 'let'));
  $('offerte-als-type').hidden = !A || simStaat.types.length >= MAX_TYPES;
}

// fix-17: types naast elkaar (zelfde periode, basis en stroomprijs; eigen warmtepompinstellingen).
function tekenTypes(reken, huidig) {
  const tbody = $('tabel-types').querySelector('tbody'); tbody.replaceChildren();
  const rij = (naam, sim, res, index) => {
    const tr = el('tr', null, index === null ? 'huidig' : '');
    cel(tr, naam);
    cel(tr, `${fmt.m3Heel(res.jaar.m3Nu - res.jaar.m3Nieuw)} m³ (${sim.besparing}%)`);
    cel(tr, `${fmt.m3Heel(res.jaar.extraKwh)}${sim.stroomVia !== 'kwh' ? ` (SCOP ${fmt.jaren(sim.stroomVia === 'aanvoer' ? res.scopEffectief : effectieveScop(sim))}${sim.stroomVia === 'aanvoer' ? (sim.aanvoerSoort === 'weer' ? ', stooklijn' : `, ${sim.aanvoer} °C`) : ''})` : ''}`);
    cel(tr, `${res.jaarBesparing < 0 ? '−' : ''}${fmt.euro(Math.abs(res.jaarBesparing))}`, res.jaarBesparing >= 0 ? 'goed' : 'slecht');
    cel(tr, fmt.euro(res.netto));
    cel(tr, res.terugverdientijd === null ? 'niet' : `${fmt.jaren(res.terugverdientijd)} jaar`, 'totaal');
    const td = el('td');
    if (index !== null) {
      const laad = el('button', 'Gebruik', 'knop'); laad.title = 'Deze instellingen bovenaan invullen'; laad.type = 'button'; laad.dataset.type = String(index); laad.dataset.doe = 'laad';
      const weg = el('button', '✕', 'knop'); weg.type = 'button'; weg.dataset.type = String(index); weg.dataset.doe = 'weg';
      weg.setAttribute('aria-label', `${naam} verwijderen`); weg.title = 'Verwijderen';
      td.append(laad, document.createTextNode(' '), weg);
    }
    tr.append(td); tbody.append(tr);
  };
  rij('Huidige instellingen', simStaat.inst, huidig, null);
  simStaat.types.forEach((t, i) => { const sim = schoneSimulatie({ ...simStaat.inst, ...t }); rij(t.naam, sim, reken(sim), i); });
  $('type-form').hidden = simStaat.types.length >= MAX_TYPES;
}

function koppelSimulatie() {
  $('type-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const t = schoonType({ ...simStaat.inst, naam: $('in-typenaam').value });
    if (!t) { melding('melding-sim', 'Geef het type een naam.', 'fout'); return; }
    simStaat.types = [...simStaat.types.filter((x) => x.naam !== t.naam), t].slice(0, MAX_TYPES);
    $('in-typenaam').value = '';
    melding('melding-sim', `Type "${t.naam}" bewaard.`, 'ok');
    bewaarSimInstellingen(); tekenSimulatie();
  });
  $('tabel-types').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-type]'); if (!b) return;
    const t = simStaat.types[Number(b.dataset.type)]; if (!t) return;
    if (b.dataset.doe === 'weg') simStaat.types = simStaat.types.filter((x) => x !== t);
    else { simStaat.inst = schoneSimulatie({ ...simStaat.inst, ...Object.fromEntries(TYPE_VELDEN.map((v) => [v, t[v]])) }); $('in-typenaam').value = t.naam; }
    bewaarSimInstellingen(); tekenSimulatie();
  });
  // fix-23: offerte toetsen
  $('offerte-form').addEventListener('submit', (e) => e.preventDefault());
  $('offerte-form').addEventListener('change', (e) => {
    const i = e.target.closest('[data-off]'); if (!i) return;
    const veld = i.dataset.off;
    if (veld === 'naam') { simStaat.offerte = schoneOfferte({ ...simStaat.offerte, naam: i.value }); bewaarSimInstellingen(); tekenSimulatie(); return; }
    const v = leesGetal(i.value);
    if (v !== null && !(Number.isFinite(v) && v >= Number(i.min) && v <= Number(i.max))) {
      melding('melding-offerte', `Vul bij "${i.closest('label').textContent.trim()}" een waarde tussen ${i.min} en ${i.max} in, of laat het leeg.`, 'fout');
      i.value = simStaat.offerte[veld] ?? ''; return;
    }
    melding('melding-offerte', '');
    simStaat.offerte = schoneOfferte({ ...simStaat.offerte, [veld]: v });
    bewaarSimInstellingen(); tekenSimulatie();
  });
  $('offerte-wis').addEventListener('click', () => {
    simStaat.offerte = schoneOfferte(null); melding('melding-offerte', 'Offerte gewist.', 'ok'); bewaarSimInstellingen(); tekenSimulatie();
  });
  $('offerte-als-type').addEventListener('click', () => {
    const A = laatsteOfferteToets && laatsteOfferteToets.offerte; if (!A) return;
    const o = simStaat.offerte;
    const stroom = o.kwhClaim !== null ? { stroomVia: 'kwh', kwhJaar: o.kwhClaim } : o.scopClaim !== null ? { stroomVia: 'scop', scop: o.scopClaim } : {};
    const t = schoonType({ ...simStaat.inst, ...stroom, besparing: Math.min(100, Math.round(laatsteOfferteToets.claimPct)),
      investering: o.prijs ?? simStaat.inst.investering, subsidie: o.subsidie ?? 0, onderhoud: o.onderhoud ?? 0, naam: `Offerte ${o.naam || ''}`.trim() });
    if (!t) return;
    simStaat.types = [...simStaat.types.filter((x) => x.naam !== t.naam), t].slice(0, MAX_TYPES);
    melding('melding-offerte', `Bewaard als type "${t.naam}" (zie Types vergelijken).`, 'ok');
    bewaarSimInstellingen(); tekenSimulatie();
  });
  laadSimInstellingen();
  $('sim-form').addEventListener('submit', (e) => e.preventDefault());
  $('sim-form').addEventListener('change', (e) => {
    if (e.target.id === 'kies-simperiode') { simStaat.periode = e.target.value; bewaarSimInstellingen(); tekenSimulatie(); return; }
    const i = e.target.closest('[data-sim]'); if (!i) return;
    if (i.dataset.sim === 'stroomVia' || i.dataset.sim === 'aanvoerSoort') { simStaat.inst = schoneSimulatie({ ...simStaat.inst, [i.dataset.sim]: i.value }); // fix-25: aanvoerSoort
      bewaarSimInstellingen(); tekenSimulatie(); return; }
    const v = leesGetal(i.value);
    const min = i.min === undefined || i.min === '' ? 1 : Number(i.min); const max = i.max === undefined || i.max === '' ? 12 : Number(i.max);
    if (!(v === null && i.dataset.leeg === 'ja') && (v === null || !(Number.isFinite(v) && v >= min && v <= max))) {
      melding('melding-sim', `Vul bij "${i.closest('label').textContent.trim()}" een waarde tussen ${min} en ${max} in.`, 'fout');
      i.value = simStaat.inst[i.dataset.sim] ?? ''; return;
    }
    melding('melding-sim', '');
    simStaat.inst = schoneSimulatie({ ...simStaat.inst, [i.dataset.sim]: v });
    bewaarSimInstellingen(); tekenSimulatie();
  });
}

// ---------- fix-18: Simulatie, zonnepanelen ----------
const ZON_SLEUTEL = 'mijnenergie.zon'; // alleen instellingen, geen verbruiksdata
const zonStaat = { soort: 'wp', inst: schoneZon(null), periode: 'laatste12', seizoen: 'zomer', varianten: [], teller: 0 };
function laadZonInstellingen() {
  try {
    const p = JSON.parse(localStorage.getItem(ZON_SLEUTEL) || '{}');
    zonStaat.inst = schoneZon(p.inst);
    if (p.soort === 'zon') zonStaat.soort = 'zon';
    if (typeof p.periode === 'string' && /^(laatste12|20\d{2})$/.test(p.periode)) zonStaat.periode = p.periode;
    if (SEIZOENEN.some((x) => x.sleutel === p.seizoen)) zonStaat.seizoen = p.seizoen;
    zonStaat.varianten = schoneVarianten(p.varianten);
  } catch { /* standaardwaarden */ }
}
function bewaarZonInstellingen() {
  const { soort, inst, periode, seizoen, varianten } = zonStaat;
  try { localStorage.setItem(ZON_SLEUTEL, JSON.stringify({ soort, inst, periode, seizoen, varianten })); } catch { /* niet erg */ }
}
const kwhTekst = (v) => `${fmt.m3Heel(v)} kWh`;
const pctTekst = (v) => `${Math.round(v)}%`;
const vandaagNL = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Amsterdam' });

/** Haalt de instraling op voor alle richtingen die nodig zijn; geeft Map azimut+helling -> Map datum -> uren, of een fout. */
async function zonInstraling(periode, configs) {
  const loc = weerLocatie();
  const tot = periode.tot > vandaagNL() ? vandaagNL() : periode.tot;
  const nodig = new Map();
  for (const z of configs) for (const az of RICHTINGEN[z.richting].azimuts) nodig.set(`${z.helling}|${az}`, [z.helling, az]);
  const uit = new Map(); let fout = null;
  await Promise.all([...nodig].map(async ([sleutel, [helling, az]]) => {
    try { uit.set(sleutel, await haalInstraling(loc, periode.van, tot, helling, az)); } catch (e) { fout = e.message; }
  }));
  return { per: uit, fout, loc };
}
/** Instraling voor één configuratie, in de vorm die simuleerZon verwacht (Map azimut -> Map datum -> uren). */
function instralingVoor(z, bron) {
  if (z.weer !== 'echt' || !bron) return null;
  return new Map(RICHTINGEN[z.richting].azimuts.map((az) => [az, bron.per.get(`${z.helling}|${az}`) || new Map()]));
}

async function tekenZon() {
  const nr = ++zonStaat.teller;
  if (!prijs.tarieven && !prijs.fout) { try { prijs.tarieven = await laadTarieven(); } catch (f) { prijs.fout = f.message; } }
  if (!kostenStaat.stroomTarieven && !kostenStaat.fout) {
    try { [kostenStaat.stroomTarieven, kostenStaat.netbeheer] = await Promise.all([laadStroomTarieven(), laadNetbeheer()]); } catch (f) { kostenStaat.fout = f.message; }
  }
  if ($('paneel-simulatie').hidden || nr !== zonStaat.teller) return;
  const stroom = staat.data.stroom.rijen;
  const ok = stroom.length > 0 && prijs.tarieven && kostenStaat.stroomTarieven;
  $('zon-geen-data').hidden = Boolean(ok);
  $('zon-met-data').hidden = !ok;
  if (prijs.fout || kostenStaat.fout) $('zon-geen-data').querySelector('p').textContent = `Tarieven konden niet geladen worden: ${prijs.fout || kostenStaat.fout}`;
  if (!ok) return;

  const z = zonStaat.inst;
  if (!$('kies-zonrichting').options.length) vulSelect($('kies-zonrichting'), Object.entries(RICHTINGEN).map(([k, r]) => [k, r.label]), z.richting);
  if (!$('kies-zonprofiel').options.length) vulSelect($('kies-zonprofiel'), Object.entries(PROFIELEN).map(([k, r]) => [k, r.label]), z.profiel);
  // fix-21: keuzelijsten paneel, omvormer, soort en schaduw (altijd bijwerken: een eigen waarde zet de keuze op "eigen")
  vulSelect($('kies-zonpaneel'), [...Object.entries(PANELEN).map(([k, r]) => [k, r.label]), ['eigen', 'Eigen waarden (datasheet)']], z.paneel);
  vulSelect($('kies-zonomvormer'), [...Object.entries(OMVORMERS).map(([k, r]) => [k, r.label]), ['eigen', 'Eigen waarden (datasheet)']], z.omvormer);
  if (!$('kies-zonomvsoort').options.length) vulSelect($('kies-zonomvsoort'), Object.entries(OMVORMER_SOORTEN).map(([k, r]) => [k, r.label]), z.omvSoort);
  vulSelect($('kies-zonbatterij'), [...Object.entries(BATTERIJEN).map(([k, r]) => [k, r.label]), ['eigen', 'Eigen waarden']], z.batterij); // fix-22
  for (const b of $('zon-form').querySelectorAll('[data-zon^="bat"]:not([data-zon="batAantal"])')) b.disabled = z.batAantal === 0;
  $('zon-bat-uitleg').textContent = z.batAantal === 0
    ? 'Geen batterij. Vul een aantal in om te zien wat een of meer batterijen opleveren; de kaart Thuisbatterij hieronder vergelijkt het alvast.'
    : `${z.batAantal} × ${String(z.batKwh).replace('.', ',')} kWh = ${String(Math.round(((z.batAantal * z.batKwh * z.batBruikbaar) / 100) * 10) / 10).replace('.', ',')} kWh bruikbaar, `
      + `${String(Math.round(z.batAantal * z.batVermogen * 10) / 10).replace('.', ',')} kW. Kosten ${fmt.euro(batterijKosten(z))}, na ${z.batLevensduur} jaar opnieuw ${fmt.euro(z.batAantal * z.batPrijs)}. `
      + 'Een stekkerbatterij mag in een gewoon stopcontact maximaal ongeveer 800 W; meer vermogen vraagt een eigen groep.';
  if (!$('kies-zonschaduw').options.length) vulSelect($('kies-zonschaduw'), Object.entries(SCHADUW).map(([k, r]) => [k, r.label]), z.schaduw);
  for (const i of $('zon-form').querySelectorAll('[data-zon]')) if (document.activeElement !== i) i.value = z[i.dataset.zon] ?? '';
  const periodes = zonPeriodes(stroom);
  if (!periodes.some((p) => p.sleutel === zonStaat.periode)) zonStaat.periode = 'laatste12';
  vulSelect($('kies-zonperiode'), periodes.map((p) => [p.sleutel, p.label]), zonStaat.periode);
  const periode = periodes.find((p) => p.sleutel === zonStaat.periode);
  const dagen = stroomInPeriode(stroom, periode);
  $('zon-kwp').textContent = `${fmt.m3Heel(z.aantal)} × ${fmt.m3Heel(z.wp)} Wp = ${String(Math.round(kwp(z) * 100) / 100).replace('.', ',')} kWp, ongeveer ${fmt.m3Heel(oppervlak(z))} m² paneel.`;
  // fix-21: uitleg omvormer en indicatie van de investering
  const paneelNiveau = OMVORMER_SOORTEN[z.omvSoort].paneelniveau;
  $('zon-omv-uitleg').textContent = (paneelNiveau
    ? 'Per paneel geregeld: schaduw op één paneel kost alleen dat paneel opbrengst. Handig bij schaduw, een dakkapel of panelen in verschillende richtingen.'
    : 'Eén omvormer voor de hele string: zakt één paneel in door schaduw, dan zakt de hele string mee. Bij een vrij dak zonder schaduw net zo goed en goedkoper.')
    + ` Kosten omvormer: ${fmt.euro(omvormerKosten(z))}, na ${z.omvLevensduur} jaar opnieuw.`;
  const indicatie = Math.round(investeringIndicatie(z) / 10) * 10;
  $('zon-indicatie').textContent = `Indicatie: ${fmt.euro(indicatie)} (panelen ${fmt.euro(z.aantal * z.wp * z.prijsWp)}, omvormer ${fmt.euro(omvormerKosten(z))}, installatie ${fmt.euro(z.aantal * z.installatie)}).`;
  $('knop-zonindicatie').hidden = Math.abs(indicatie - z.investering) < 1;
  $('knop-zonindicatie').dataset.waarde = String(indicatie);

  let bron = null;
  if (z.weer === 'echt') {
    melding('melding-zon', `Zoninstraling ophalen voor ${weerLocatie().naam}…`);
    const configs = [z, ...zonStaat.varianten.map((v) => schoneZon({ ...z, ...v }))];
    bron = await zonInstraling(periode, configs);
    if (nr !== zonStaat.teller) return;
    melding('melding-zon', bron.fout ? `Weerdata ophalen lukte niet (${bron.fout}); de app rekent met een gemiddeld jaar.` : '', bron.fout ? 'fout' : '');
    if (bron.fout && !bron.per.size) bron = null;
  } else melding('melding-zon', '');

  const ctx = (cfg) => ({
    instraling: instralingVoor(cfg, bron), loc: weerLocatie(),
    t: { gas: prijs.tarieven, stroom: kostenStaat.stroomTarieven, netbeheer: kostenStaat.netbeheer },
    kostInst: { kosten: adresKosten(), contracten: adresContracten(), vastGas: prijs.vast === 'cbs' ? 'cbs' : prijs.eigen },
  });
  const res = simuleerZon(dagen, z, ctx(z));
  const j = res.jaar;

  // tegels (per jaar)
  const tegels = $('zon-tegels'); tegels.replaceChildren();
  const besp = tegel('Besparing per jaar vanaf 2027', fmt.euro(Math.abs(res.besparing)), '', null, null,
    `met saldering (t/m 2026) was het ${fmt.euro(res.metSaldering)}`);
  besp.querySelector('.big').classList.add(res.besparing >= 0 ? 'goed' : 'slecht');
  tegels.append(
    tegel('Opwek per jaar', fmt.m3Heel(j.opwek), 'kWh', null, null, `${fmt.m3Heel(res.specifiek)} kWh per kWp; je verbruikt ${kwhTekst(j.verbruik)}`),
    tegel(z.batAantal ? 'Zelf gebruikt' : 'Direct zelf gebruikt', pctTekst(res.eigenPct), '', null, null, z.batAantal
      ? `van de opwek (${kwhTekst(j.eigen)} direct, ${kwhTekst(j.laad)} via de batterij); ${kwhTekst(j.terug)} gaat terug het net op`
      : `van de opwek (${kwhTekst(j.eigen)}); ${kwhTekst(j.terug)} gaat terug het net op`),
    tegel('Zelf opgewekt', pctTekst(res.zelfPct), '', null, null, `van je verbruik; de rest (${kwhTekst(j.net)}) haal je van het net`),
    besp,
    tegel('Terugverdientijd', res.terugverdientijd === null ? '—' : fmt.jaren(res.terugverdientijd), res.terugverdientijd === null ? '' : 'jaar', null, null,
      `investering ${fmt.euro(res.netto)}${z.batAantal ? ' incl. batterij' : ''}; na ${z.levensduur} jaar ${res.levensduurSaldo >= 0 ? 'winst' : 'verlies'} ${fmt.euro(Math.abs(res.levensduurSaldo))}`),
  );
  const marge = z.vergoeding - z.terugkosten;
  const zelf = j.eigen + j.uit; // fix-22: direct en via de batterij
  $('zon-samenvatting').textContent = `${z.batAantal ? 'Zelf gebruikte stroom (direct en uit de batterij)' : 'Direct zelf gebruikte stroom'} bespaart ${fmt.euro(j.eigenEuro)} per jaar (gemiddeld € ${fmt.eff(zelf > 0 ? j.eigenEuro / zelf : 0)} per kWh). `
    + `Teruglevering levert vanaf 2027 ${marge >= 0 ? '' : 'min '}${fmt.euro(Math.abs(j.terug * marge))} per jaar op (€ ${fmt.eff(marge)} per kWh na terugleverkosten). `
    + (res.terugverdientijd === null ? `Met deze instellingen verdien je de investering binnen ${z.levensduur} jaar niet terug.` : `Je verdient de investering terug in ${jarenTekst(res.terugverdientijd)}.`);

  // gemiddelde dag per seizoen (zelfde schaal voor alle seizoenen)
  for (const b of $('kies-seizoen').querySelectorAll('button')) {
    const aan = b.dataset.waarde === zonStaat.seizoen; b.classList.toggle('aan', aan); b.setAttribute('aria-pressed', String(aan));
  }
  const s = res.seizoenen.find((x) => x.sleutel === zonStaat.seizoen);
  const max = Math.max(...res.seizoenen.flatMap((x) => x.uren.map((u) => u.net + u.eigen + u.terug + u.uit + u.laad)));
  for (const l of document.querySelectorAll('.zon-bat-legenda')) l.hidden = z.batAantal === 0; // fix-22
  zonStaven($('grafiek-zondag'), s.dagen ? s.uren : [], 'uur', { max });
  const dagSom = (veld) => s.uren.reduce((a, u) => a + u[veld], 0);
  const zonUren = s.uren.filter((u) => u.opwek > 0.05 * kwp(z)).map((u) => u.uur);
  $('zon-dag-uitleg').textContent = !s.dagen ? `Geen stroomdata in de ${s.label.toLowerCase()} van deze periode.`
    : `${s.label}, gemiddeld per dag (${s.dagen} dagen): verbruik ${fmt.m3(dagSom('verbruik'))} kWh, opwek ${fmt.m3(dagSom('opwek'))} kWh, `
      + `waarvan ${fmt.m3(dagSom('eigen'))} kWh direct zelf gebruikt${z.batAantal ? ` en ${fmt.m3(dagSom('uit'))} kWh uit de batterij` : ''}. `
      + (zonUren.length ? `De panelen leveren vooral tussen ${zonUren[0]}:00 en ${zonUren[zonUren.length - 1] + 1}:00.` : '');

  zonStaven($('grafiek-zonmaand'), res.rijen, 'maand');
  terugverdienGrafiek($('grafiek-zonterug'), res.punten, res.terugverdientijd);
  tekenVarianten(res, (cfg) => simuleerZon(dagen, cfg, ctx(cfg)));
  tekenZonTypen(res, (cfg) => simuleerZon(dagen, cfg, ctx(cfg))); // fix-21
  tekenBatterij(res, (cfg) => simuleerZon(dagen, cfg, ctx(cfg))); // fix-22

  const tbody = $('tabel-zon').querySelector('tbody'); tbody.replaceChildren();
  for (const r of [...res.rijen].reverse()) {
    const tr = el('tr');
    cel(tr, periodeLabel(r.maand, 'maand') + (r.volledig ? '' : ` (${r.dagen} d)`));
    for (const v of [r.verbruik, r.opwek, r.eigen, r.uit, r.terug, r.net]) cel(tr, fmt.m3Heel(v)); // fix-22: uit de batterij
    cel(tr, fmt.euro(r.besparing), 'totaal');
    tbody.append(tr);
  }

  const noten = [];
  noten.push(`Opwek: ${z.weer === 'echt' && bron ? `werkelijke zoninstraling en temperatuur op het paneelvlak per uur (Open-Meteo, ${weerLocatie().naam})` : 'een gemiddeld jaar voor Midden-Nederland (ongeveer 960 kWh per kWp bij zuid, 35°), verdeeld over de uren met de zonnestand'}, met per uur de verliezen van paneel en omvormer (zie Paneel en omvormer).`);
  if (z.weer !== 'echt' || !bron) noten.push('Met een gemiddeld jaar zijn de verschillen bij weinig licht en warmte kleiner dan in werkelijkheid, omdat heldere en bewolkte dagen zijn uitgemiddeld.');
  if (res.gemiddeldeDagen > 0) noten.push(`Voor ${res.gemiddeldeDagen} dagen zonder weerdata (meestal de laatste dagen) is een gemiddelde dag gebruikt.`);
  noten.push('Je verbruik per uur is geschat uit je dagverbruik; met een P1-meter of kwartierdata kan dit later precies.');
  if (res.maandenTeller < 12) noten.push(`Er is stroomdata voor ${res.maandenTeller} van de 12 maanden; de jaarbedragen zijn daarnaar omgerekend.`);
  if (res.bestaandeTerug > 1) noten.push('Je stroomdata bevat al teruglevering. Het verbruik in je meter is dan al verminderd met eigen opwek, dus deze simulatie onderschat je echte verbruik.');
  if (res.zonderContract) noten.push('Op dagen zonder contract is het vaste vergelijkingstarief uit Kosten gebruikt.');
  if (z.batAantal) noten.push(`De batterij laadt alleen met eigen zonnestroom en ontlaadt zodra je meer verbruikt dan de panelen leveren (${Math.round(res.cycli)} volle cycli per jaar). Sluipverbruik ${kwhTekst(j.sluip)} per jaar.`);
  noten.push('Niet meegenomen: prijsstijgingen en handelen met de batterij op een dynamisch contract.');
  $('zon-noot').textContent = noten.join(' ');
}

// ---------- fix-21: paneel- en omvormertypes ----------
const kortLabel = (l) => l.replace(/ \(.*\)$/, '');
function typeNaam(z) {
  const p = z.paneel === 'eigen' ? 'eigen paneel' : kortLabel(PANELEN[z.paneel].label);
  const o = z.omvormer === 'eigen' ? OMVORMER_SOORTEN[z.omvSoort].label.toLowerCase() : kortLabel(OMVORMERS[z.omvormer].label).toLowerCase();
  return `${p}, ${o}`;
}
const pct1 = (v) => `${String(Math.round(v * 10) / 10).replace('.', ',')}%`;

function tekenZonTypen(huidig, reken) {
  const z = zonStaat.inst; const v = huidig.verliezen;
  const schaduw = SCHADUW[z.schaduw];
  const verlies = [
    ['Weinig licht', v.lowlight, `bij lage instraling werkt het paneel minder goed (${pct1(z.lowlight)} lager rendement bij 200 W/m²)`],
    ['Warmte', v.temp, `per graad boven 25 °C in de cel ${pct1(Math.abs(z.tempco))} minder; in de winter juist iets meer`],
    ['Schaduw en overig', v.schaduwOverig, `${schaduw.label.toLowerCase()} met ${OMVORMER_SOORTEN[z.omvSoort].paneelniveau ? 'regeling per paneel' : 'één string'}, plus ${pct1(z.overig)} kabels, vuil en sneeuw`],
    ['Omvormer', v.omvormer, `omzetting naar wisselstroom (${pct1(z.omvRendement)} Europees, ${pct1(z.omvDeellast)} bij 10% vermogen)`],
  ];
  if (v.afgekapt >= 0.05) verlies.push(['Afgekapt', v.afgekapt, `de omvormer levert maximaal ${z.omvVermogen}% van de Wp`]);
  verlies.push(['Totaal', v.totaal, `van de opwek die er bij 25 °C zonder verliezen was geweest (${fmt.m3Heel(huidig.specifiek)} kWh per kWp over)`]);
  const tb = $('tabel-zonverlies').querySelector('tbody'); tb.replaceChildren();
  for (const [naam, waarde, uitleg] of verlies) {
    const tr = el('tr', null, naam === 'Totaal' ? 'huidig' : ''); cel(tr, naam); cel(tr, pct1(waarde)); cel(tr, uitleg, 'klein'); tb.append(tr);
  }
  // Elke rij: dezelfde instellingen met een ander type; investering = de indicatie, zodat de rijen eerlijk vergelijken.
  const rijTypen = (tabel, lijst, kies, huidigeSleutel, kolommen, soort) => {
    const body = $(tabel).querySelector('tbody'); body.replaceChildren();
    const bekijk = [...Object.keys(lijst)];
    if (huidigeSleutel === 'eigen') bekijk.unshift('eigen');
    for (const k of bekijk) {
      const cfg0 = k === 'eigen' ? z : kies(z, k);
      const cfg = { ...cfg0, investering: Math.round(investeringIndicatie(cfg0) / 10) * 10 };
      const res = reken(cfg);
      const tr = el('tr', null, k === huidigeSleutel ? 'huidig' : '');
      cel(tr, k === 'eigen' ? 'Eigen waarden' : lijst[k].label);
      for (const t of kolommen(cfg)) cel(tr, t, 'klein');
      cel(tr, fmt.m3Heel(res.jaar.opwek)); cel(tr, fmt.m3Heel(res.specifiek), 'klein');
      cel(tr, fmt.euro(res.besparing), res.besparing >= 0 ? 'goed' : 'slecht');
      cel(tr, fmt.euro(cfg.investering));
      cel(tr, res.terugverdientijd === null ? 'niet' : `${fmt.jaren(res.terugverdientijd)} jaar`, 'totaal');
      const td = el('td');
      if (k !== huidigeSleutel) {
        const b = el('button', 'Kies', 'knop'); b.type = 'button'; b.dataset.type = soort; b.dataset.sleutel = k;
        b.title = 'Dit type bovenaan invullen'; td.append(b);
      }
      tr.append(td); body.append(tr);
    }
  };
  rijTypen('tabel-zonpanelen', PANELEN, kiesPaneel, z.paneel,
    (c) => [`${c.wp} Wp, ${pct1(c.rendement)}`, `−${pct1(c.lowlight)} / ${String(c.tempco).replace('.', ',').replace('-', '−')}`], 'paneel');
  rijTypen('tabel-zonomvormers', OMVORMERS, kiesOmvormer, z.omvormer,
    (c) => [`${pct1(c.omvRendement)} / ${pct1(c.omvDeellast)}`, `${c.omvLevensduur} jaar`], 'omvormer');
  $('zon-typen-noot').textContent = `Elke rij heeft ${z.aantal} panelen; een paneel met meer Wp levert dus meer op. Per kWp laat zien hoe goed een type met het Nederlandse weer omgaat. Weinig licht / warmte: minder rendement bij 200 W/m² en de temperatuurcoëfficiënt in % per °C. `
    + '* Investering = indicatie uit prijs per Wp, omvormer en installatie per paneel, zodat de rijen eerlijk vergelijken; '
    + 'de vervanging van de omvormer telt mee in de terugverdientijd. Specificaties en prijzen zijn indicaties (december 2026, datasheets van de fabrikanten en Nederlandse prijsvergelijkers). '
    + 'Low-light-waarden staan zelden op een datasheet; waar ze ontbreken zijn ze geschat naar techniek. Vraag je installateur om het datasheet en vul de echte waarden in bij Eigen waarden.';
}

// ---------- fix-22: thuisbatterij ----------
/** Terugverdientijd van alleen de batterij: kosten tegen de extra besparing, met vervanging; null als dat niet lukt binnen de levensduur van de panelen. */
function batterijTerug(kosten, extra, cfg) {
  if (kosten <= 0) return 0;
  let saldo = -kosten;
  for (let j = 1; j <= cfg.levensduur; j++) {
    const opbrengst = extra * (1 - cfg.degradatie / 100) ** (j - 1) - (j % cfg.batLevensduur === 0 && j < cfg.levensduur ? cfg.batAantal * cfg.batPrijs : 0);
    const vorig = saldo; saldo += opbrengst;
    if (saldo >= 0 && opbrengst > 0) return j - 1 + (-vorig / opbrengst);
  }
  return null;
}
function tekenBatterij(huidig, reken) {
  const z = zonStaat.inst;
  const zonder = z.batAantal === 0 ? huidig : reken({ ...z, batAantal: 0 });
  const rij = (tbody, naam, cfg, res, knop, isHuidig) => {
    const tr = el('tr', null, isHuidig ? 'huidig' : '');
    cel(tr, naam);
    cel(tr, cfg.batAantal ? `${String(Math.round(((cfg.batAantal * cfg.batKwh * cfg.batBruikbaar) / 100) * 10) / 10).replace('.', ',')} kWh` : '—', 'klein');
    cel(tr, pctTekst(res.zelfPct));
    cel(tr, kwhTekst(res.jaar.terug));
    cel(tr, cfg.batAantal ? `${kwhTekst(res.jaar.uit)} (${Math.round(res.cycli)} cycli)` : '—', 'klein');
    const extra = res.besparing - zonder.besparing;
    cel(tr, cfg.batAantal ? fmt.euro(extra) : '—', cfg.batAantal ? (extra >= 0 ? 'goed' : 'slecht') : '');
    const kosten = batterijKosten(cfg);
    cel(tr, cfg.batAantal ? fmt.euro(kosten) : '—');
    const tijd = cfg.batAantal ? batterijTerug(kosten, extra, cfg) : null;
    cel(tr, !cfg.batAantal ? '—' : (tijd === null ? `niet in ${cfg.levensduur} jaar` : `${fmt.jaren(tijd)} jaar`), 'totaal');
    const td = el('td');
    if (!isHuidig) {
      const b = el('button', 'Kies', 'knop'); b.type = 'button'; b.title = 'Deze batterij bovenaan invullen';
      Object.assign(b.dataset, knop); td.append(b);
    }
    tr.append(td); tbody.append(tr);
  };
  const naamType = z.batterij === 'eigen' ? 'eigen batterij' : BATTERIJEN[z.batterij].label.replace(/ \(.*\)$/, '');
  const tbA = $('tabel-zonbataantal').querySelector('tbody'); tbA.replaceChildren();
  for (const n of [0, 1, 2, 3, 4]) {
    const cfg = { ...z, batAantal: n };
    rij(tbA, n === 0 ? 'Geen batterij' : `${n} × ${naamType}`, cfg, n === z.batAantal ? huidig : reken(cfg), { batAantal: String(n) }, n === z.batAantal);
  }
  if (z.batAantal > 4) rij(tbA, `${z.batAantal} × ${naamType}`, z, huidig, {}, true);
  const n = Math.max(1, z.batAantal);
  $('zon-battype-kop').textContent = `Batterijtypes (${n} stuks)`;
  const tbT = $('tabel-zonbattype').querySelector('tbody'); tbT.replaceChildren();
  const sleutels = [...(z.batterij === 'eigen' ? ['eigen'] : []), ...Object.keys(BATTERIJEN)];
  for (const k of sleutels) {
    const cfg = k === 'eigen' ? { ...z, batAantal: n } : kiesBatterij({ ...z, batAantal: n }, k);
    const isHuidig = k === z.batterij && z.batAantal > 0;
    rij(tbT, k === 'eigen' ? 'Eigen waarden' : BATTERIJEN[k].label, cfg, isHuidig ? huidig : reken(cfg), { batterij: k, batAantal: String(n) }, isHuidig);
  }
  $('zon-bat-noot').textContent = 'Extra besparing = wat de batterij per jaar bovenop de panelen oplevert (vanaf 2027, zonder saldering): stroom die je anders terugleverde '
    + 'gebruik je later zelf, min laadverlies en sluipverbruik. Batterij terugverdiend = kosten van de batterij tegen die extra besparing, met vervanging na de ingestelde jaren. '
    + 'Met saldering (t/m 2026) levert een batterij vrijwel niets op. Prijzen en specificaties zijn indicaties (december 2026, fabrikanten en Nederlandse prijsvergelijkers).';
}

function tekenVarianten(huidig, reken) {
  const tbody = $('tabel-varianten').querySelector('tbody'); tbody.replaceChildren();
  const rij = (naam, cfg, res, index) => {
    const tr = el('tr', null, index === null ? 'huidig' : '');
    cel(tr, naam);
    cel(tr, `${cfg.aantal}×${cfg.wp} Wp ${RICHTINGEN[cfg.richting].label.toLowerCase().replace(/ \(.*\)/, '')} ${cfg.helling}°, ${typeNaam(cfg)}${cfg.batAantal ? `, ${cfg.batAantal} × ${String(cfg.batKwh).replace('.', ',')} kWh batterij` : ''}`, 'klein');
    cel(tr, fmt.m3Heel(res.jaar.opwek));
    cel(tr, pctTekst(res.eigenPct));
    cel(tr, fmt.euro(res.besparing), res.besparing >= 0 ? 'goed' : 'slecht');
    cel(tr, fmt.euro(res.netto));
    cel(tr, res.terugverdientijd === null ? 'niet' : `${fmt.jaren(res.terugverdientijd)} jaar`, 'totaal');
    const td = el('td');
    if (index !== null) {
      const laad = el('button', 'Gebruik', 'knop'); laad.type = 'button'; laad.title = 'Deze instellingen bovenaan invullen'; laad.dataset.variant = String(index); laad.dataset.doe = 'laad';
      const weg = el('button', '✕', 'knop'); weg.type = 'button'; weg.dataset.variant = String(index); weg.dataset.doe = 'weg';
      weg.setAttribute('aria-label', `${naam} verwijderen`); weg.title = 'Verwijderen';
      td.append(laad, document.createTextNode(' '), weg);
    }
    tr.append(td); tbody.append(tr);
  };
  rij('Huidige instellingen', zonStaat.inst, huidig, null);
  zonStaat.varianten.forEach((v, i) => { const cfg = schoneZon({ ...zonStaat.inst, ...v }); rij(v.naam, cfg, reken(cfg), i); });
  $('variant-form').hidden = zonStaat.varianten.length >= MAX_VARIANTEN;
}

function koppelZon() {
  laadZonInstellingen();
  $('kies-simsoort').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-waarde]'); if (!b) return;
    zonStaat.soort = b.dataset.waarde === 'zon' ? 'zon' : 'wp'; bewaarZonInstellingen(); tekenSimulatie();
  });
  $('kies-seizoen').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-waarde]'); if (!b) return;
    zonStaat.seizoen = b.dataset.waarde; bewaarZonInstellingen(); tekenZon();
  });
  $('zon-form').addEventListener('submit', (e) => e.preventDefault());
  $('zon-form').addEventListener('change', (e) => {
    if (e.target.id === 'kies-zonperiode') { zonStaat.periode = e.target.value; bewaarZonInstellingen(); tekenZon(); return; }
    const i = e.target.closest('[data-zon]'); if (!i) return;
    const veld = i.dataset.zon;
    // fix-21: een type kiezen vult de datasheetwaarden; een eigen waarde zet de keuze op "Eigen waarden"
    if (veld === 'paneel') { zonStaat.inst = kiesPaneel(zonStaat.inst, i.value); bewaarZonInstellingen(); tekenZon(); return; }
    if (veld === 'omvormer') { zonStaat.inst = kiesOmvormer(zonStaat.inst, i.value); bewaarZonInstellingen(); tekenZon(); return; }
    if (veld === 'batterij') { zonStaat.inst = kiesBatterij(zonStaat.inst, i.value); bewaarZonInstellingen(); tekenZon(); return; } // fix-22
    const eigen = PANEEL_VELDEN.includes(veld) ? { paneel: 'eigen' } : (OMVORMER_VELDEN.includes(veld) ? { omvormer: 'eigen' } : (BATTERIJ_VELDEN.includes(veld) ? { batterij: 'eigen' } : {}));
    if (i.tagName === 'SELECT') { zonStaat.inst = schoneZon({ ...zonStaat.inst, ...eigen, [veld]: i.value }); bewaarZonInstellingen(); tekenZon(); return; }
    const v = leesGetal(i.value);
    const min = Number(i.min); const max = Number(i.max);
    if (!(v === null && i.dataset.leeg === 'ja') && (v === null || !(Number.isFinite(v) && v >= min && v <= max))) {
      melding('melding-zon', `Vul bij "${i.closest('label').textContent.trim()}" een waarde tussen ${min} en ${max} in.`, 'fout');
      i.value = zonStaat.inst[i.dataset.zon] ?? ''; return;
    }
    melding('melding-zon', '');
    zonStaat.inst = schoneZon({ ...zonStaat.inst, ...eigen, [veld]: v });
    bewaarZonInstellingen(); tekenZon();
  });
  // fix-21: indicatie overnemen en een type kiezen uit de vergelijking
  $('knop-zonindicatie').addEventListener('click', (e) => {
    const w = Number(e.currentTarget.dataset.waarde); if (!Number.isFinite(w)) return;
    zonStaat.inst = schoneZon({ ...zonStaat.inst, investering: w }); bewaarZonInstellingen(); tekenZon();
  });
  $('zon-batterij').addEventListener('click', (e) => { // fix-22
    const b = e.target.closest('button[data-bat-aantal]'); if (!b) return;
    let z = schoneZon({ ...zonStaat.inst, batAantal: Number(b.dataset.batAantal) });
    if (b.dataset.batterij && b.dataset.batterij !== 'eigen') z = kiesBatterij(z, b.dataset.batterij);
    zonStaat.inst = z; bewaarZonInstellingen(); tekenZon();
  });
  $('zon-typen').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-type]'); if (!b) return;
    zonStaat.inst = b.dataset.type === 'paneel' ? kiesPaneel(zonStaat.inst, b.dataset.sleutel) : kiesOmvormer(zonStaat.inst, b.dataset.sleutel);
    const lijst = b.dataset.type === 'paneel' ? PANELEN : OMVORMERS;
    if (Object.hasOwn(lijst, b.dataset.sleutel)) melding('melding-zon', `Gekozen: ${lijst[b.dataset.sleutel].label}. De investering blijft staan; neem zo nodig de indicatie over.`, 'ok');
    bewaarZonInstellingen(); tekenZon();
  });
  $('variant-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const v = schoneVariant({ ...zonStaat.inst, naam: $('in-variantnaam').value });
    if (!v) { melding('melding-zon', 'Geef de variant een naam.', 'fout'); return; }
    zonStaat.varianten = [...zonStaat.varianten.filter((x) => x.naam !== v.naam), v].slice(0, MAX_VARIANTEN);
    $('in-variantnaam').value = '';
    melding('melding-zon', `Variant "${v.naam}" bewaard.`, 'ok');
    bewaarZonInstellingen(); tekenZon();
  });
  $('tabel-varianten').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-variant]'); if (!b) return;
    const v = zonStaat.varianten[Number(b.dataset.variant)]; if (!v) return;
    if (b.dataset.doe === 'weg') zonStaat.varianten = zonStaat.varianten.filter((x) => x !== v);
    else { zonStaat.inst = schoneZon({ ...zonStaat.inst, ...Object.fromEntries(VARIANT_VELDEN.map((k) => [k, v[k]])) }); $('in-variantnaam').value = v.naam; }
    bewaarZonInstellingen(); tekenZon();
  });
}

// ---------- fix-36: importeren in twee stappen ----------
// voorstel = ingelezen maar nog niet opgeslagen; terug = vorige gegevens, alleen in het geheugen van deze pagina.
const importStap = { voorstel: null, terug: null, bezig: false };
const aantalDagen = (n) => `${n.toLocaleString('nl-NL')} ${n === 1 ? 'dag' : 'dagen'}`;

function wisImportStap() {
  importStap.voorstel = null;
  importStap.terug = null;
  $('import-voorstel').hidden = true;
  $('knop-import-terug').hidden = true;
}

/** Stap 1: bestanden lezen. Er wordt nog niets opgeslagen. */
async function leesVoorImport(bestanden) {
  if (importStap.bezig) return;
  wisImportStap();
  const doel = { opslag, adres: staat.adres };
  const regels = [];
  const gasDagen = { gewoon: [], aanvullen: [] }; // aanvullen = uit meterstanden, overschrijft geen bestaande dagen
  const standen = { gas: [], stroom: [] };
  const namen = { gas: [], stroom: [] };
  let fouten = 0;
  melding('melding-import', `Bezig met inlezen van ${bestanden.length} ${bestanden.length === 1 ? 'bestand' : 'bestanden'}…`);
  for (const bestand of bestanden) {
    try {
      const r = await leesImportBestand(bestand);
      if (r.soort === 'meterstanden') {
        standen[r.drager].push(...r.standen);
        namen[r.drager].push(bestand.name);
        regels.push(`✓ ${r.uitleg}: ${r.standen.length} standen.`);
      } else {
        gasDagen.gewoon = voegSamen(gasDagen.gewoon, r.dagen).dagen;
        namen.gas.push(bestand.name);
        regels.push(`✓ ${r.uitleg}: ${r.dagen.length} ${r.dagen.length === 1 ? 'dag' : 'dagen'} (${r.dagen[0].datum} t/m ${r.dagen[r.dagen.length - 1].datum}).`, ...r.waarschuwingen.map((w) => `   ${w}`));
      }
    } catch (fout) {
      fouten++;
      regels.push(`✗ ${bestand.name}: ${fout.message}`);
    }
  }
  // Meterstanden van alle bestanden samen omzetten, zodat jaargrenzen goed gaan.
  const stroomNieuw = [];
  for (const drager of ['gas', 'stroom']) {
    if (!standen[drager].length) continue;
    try {
      const { dagen, meldingen } = standenNaarDagen(standen[drager]);
      regels.push(`Meterstanden ${drager}: ${dagen.length} dagen berekend (${dagen[0].datum} t/m ${dagen[dagen.length - 1].datum}).`, ...meldingen.map((m) => `   ${m}`));
      if (drager === 'gas') {
        gasDagen.aanvullen = dagen.map((d) => ({ datum: d.datum, m3: d.waarden[0], m3_dag: null, m3_nacht: null, euro: null, temp_gem: null, temp_min: null, temp_max: null, geschat_uren: d.geschat ? 1 : 0 }));
      } else {
        stroomNieuw.push(...dagen.map((d) => ({ datum: d.datum, kwh_normaal: d.waarden[0] ?? null, kwh_dal: d.waarden[1] ?? null, terug_normaal: d.waarden[2] ?? null, terug_dal: d.waarden[3] ?? null, geschat: d.geschat ? 1 : 0, temp_gem: null, temp_min: null, temp_max: null })));
      }
    } catch (fout) {
      fouten++;
      regels.push(`✗ Meterstanden ${drager}: ${fout.message}`);
    }
  }
  // fix-37: welke dagen heeft de P1-meter ook gemeten?
  let p1Rijen = { gas: [], stroom: [] };
  const datums = [...gasDagen.gewoon, ...stroomNieuw].map((d) => d.datum).sort();
  if (p1Actief() && datums.length) {
    try {
      p1Rijen = p1NaarDagen(schoneMetingen(await opslag.p1Dagen(datums[0], volgendeDag(datums.at(-1)))));
    } catch (fout) {
      melding('melding-import', `De P1-metingen konden niet worden opgehaald (${fout.message}). Er is niets opgeslagen. Kies je bestanden opnieuw.`, 'fout');
      return;
    }
  }
  if (opslag !== doel.opslag || staat.adres !== doel.adres) { melding('melding-import', 'Het adres of de opslag is gewisseld. Kies je bestanden opnieuw.', 'let-op'); return; }
  if (!gasDagen.gewoon.length && !gasDagen.aanvullen.length && !stroomNieuw.length) { melding('melding-import', regels.join('\n'), 'fout'); return; }
  importStap.voorstel = { gelezen: { gas: gasDagen.gewoon, gasAanvullen: gasDagen.aanvullen, stroom: stroomNieuw }, p1Rijen, namen, regels, fouten };
  for (const r of document.querySelectorAll('input[name="p1-keuze"]')) r.checked = false; // fix-37: altijd zelf kiezen
  $('in-vervang').checked = false; // bij elke import opnieuw kiezen
  $('import-wis').open = false; // fix-38
  melding('melding-import', '');
  toonImportVoorstel();
}

/** fix-37: gekozen bron voor dagen die ook door de P1-meter zijn gemeten: 'bestand', 'p1' of null. */
const p1Keuze = () => document.querySelector('input[name="p1-keuze"]:checked')?.value ?? null;

/** fix-37: vraagt welke bron telt als bestand en P1-meter dezelfde dagen hebben. Geeft true als er nog gekozen moet worden. */
function toonP1Keuze(v) {
  const overlap = p1Overlap(v.gelezen, v.p1Rijen);
  const regels = Object.values(DRAGERS).filter((d) => overlap[d.naam]).map((d) => {
    const o = overlap[d.naam];
    const periode = o.dagen === 1 ? datumNL(o.van) : `${datumNL(o.van)} t/m ${datumNL(o.tot)}`;
    return `${d.titel}, ${aantalDagen(o.dagen)} (${periode}): bestand ${getalNL(o.bestand, 1)} ${d.eenheid}, P1-meter ${getalNL(o.p1, 1)} ${d.eenheid}.`;
  });
  $('import-p1').hidden = !regels.length;
  $('import-p1-uitleg').textContent = regels.length ? `Deze dagen heeft de P1-meter ook gemeten. Ze worden niet opgeteld: één van beide telt.\n${regels.join('\n')}` : '';
  return regels.length > 0 && !p1Keuze();
}

/** fix-38: "In december 2026 staat daarna 174,0 m³: ..." */
function opbouwTekst(d, o) {
  const maand = `${MAANDEN[Number(o.maand.slice(5)) - 1]} ${o.maand.slice(0, 4)}`;
  const g = (w) => `${getalNL(w, 1)} ${d.eenheid}`;
  const begin = `In ${maand} staat daarna ${g(o.totaal)} ${d.naam}: ${g(o.uitBestand)} op de ${aantalDagen(o.dagenBestand)} uit je bestand`;
  if (!o.anders.length) return `${begin}.`;
  const som = o.anders.reduce((t, r) => t + r.verbruik, 0);
  const los = o.anders.length <= 10 ? ` (${o.anders.map((r) => `${datumNL(r.datum).replace(/ \d{4}$/, '')}: ${g(r.verbruik)}`).join(', ')})` : '';
  return `${begin} en ${g(som)} op ${aantalDagen(o.anders.length)} die niet in je bestand ${o.anders.length === 1 ? 'zit' : 'zitten'}${los}.`;
}

/** fix-38: zegt precies welke gegevens het wis-vinkje weggooit. */
function toonWisKeuze(v) {
  const delen = Object.values(DRAGERS).filter((d) => (d.naam === 'gas' ? v.gelezen.gas.length + v.gelezen.gasAanvullen.length : v.gelezen.stroom.length) && heeftData(d.naam)).map((d) => {
    const r = staat.data[d.naam].rijen;
    return `${aantalDagen(r.length)} ${d.naam} van ${datumNL(r[0].datum)} t/m ${datumNL(r.at(-1).datum)}`;
  });
  $('import-wis').hidden = !delen.length;
  $('import-wis-tekst').textContent = `Wis eerst alle ${delen.join(' en alle ')}`;
}

/** Stap 2: laten zien wat er gaat gebeuren. */
function toonImportVoorstel() {
  const v = importStap.voorstel;
  if (!v) return;
  const lijst = $('import-regels');
  lijst.replaceChildren();
  const ja = $('knop-import-ja');
  const waarschuwing = $('import-waarschuwing');
  waarschuwing.textContent = '';
  let plan;
  try {
    plan = maakImportPlan(staat.data, metP1Keuze(v.gelezen, v.p1Rijen, p1Keuze()), $('in-vervang').checked);
  } catch (fout) {
    wisImportStap();
    melding('melding-import', `${v.regels.join('\n')}\n${fout.message}`, 'fout');
    return;
  }
  $('import-gelezen').textContent = v.regels.join('\n');
  const weg = [];
  let telt = 0; let leeg = false;
  for (const d of Object.values(DRAGERS)) {
    const p = plan[d.naam];
    if (!p) continue;
    if (!p.rijen.length) { leeg = true; lijst.append(el('li', `${d.titel}: alleen lege dagen of dagen van vandaag of later, niets om op te slaan.`)); continue; }
    telt += p.nieuw + p.bijgewerkt;
    const delen = [`${p.nieuw.toLocaleString('nl-NL')} nieuw`, `${p.bijgewerkt.toLocaleString('nl-NL')} bijgewerkt`];
    if (p.behouden) delen.push(`${p.behouden} behouden omdat de nieuwe 0 ${d.eenheid} gaven`);
    if (p.overgeslagen) delen.push(`${p.overgeslagen} uit meterstanden overgeslagen omdat er al gegevens waren`);
    if (p.toekomst) delen.push(`${p.toekomst} van vandaag of later weggelaten`);
    if (p.leegVooraf) delen.push(`${p.leegVooraf} lege vóór het eerste verbruik weggelaten`);
    const li = el('li');
    li.append(el('b', `${d.titel}: `), document.createTextNode(`${delen.join(', ')}. Daarna ${aantalDagen(p.rijen.length)}, van ${datumNL(p.rijen[0].datum)} t/m ${datumNL(p.rijen.at(-1).datum)}.`));
    if (p.voorbeeldWeg) li.append(document.createTextNode(' De voorbeelddata gaat weg.'));
    lijst.append(li);
    const opbouw = maandOpbouw(d.naam, p.rijen, d.naam === 'gas' ? [...v.gelezen.gas, ...v.gelezen.gasAanvullen] : v.gelezen.stroom);
    if (opbouw) lijst.append(el('li', opbouwTekst(d, opbouw)));
    if (p.verdwijnt) weg.push(`${aantalDagen(p.verdwijnt)} ${d.naam}`);
  }
  const enkel = weg.length === 1 && weg[0].startsWith('1 dag ');
  if (weg.length) waarschuwing.textContent = `Let op: er ${enkel ? 'verdwijnt' : 'verdwijnen'} ${weg.join(' en ')} die nu wel in de app ${enkel ? 'staat' : 'staan'}, maar niet in wat je inlaadt.`;
  ja.textContent = weg.length ? `Vervangen en ${weg.join(' en ')} verwijderen` : 'Importeren';
  ja.classList.toggle('primair', !weg.length);
  ja.classList.toggle('gevaar', weg.length > 0);
  const kiesNog = toonP1Keuze(v); // fix-37
  toonWisKeuze(v); // fix-38
  ja.disabled = kiesNog || leeg || telt === 0;
  if (kiesNog) ja.textContent = 'Kies eerst: P1-meting overschrijven?';
  $('import-voorstel').hidden = false;
  $('import-voorstel').scrollIntoView({ block: 'nearest' });
}

/** Stap 3: opslaan na bevestiging. */
async function voerImportUit() {
  const v = importStap.voorstel;
  if (!v || importStap.bezig || $('knop-import-ja').disabled) return;
  if (p1.bezig) { melding('melding-import', 'De P1-meter wordt net bijgewerkt. Tik over een paar tellen nog eens.', 'let-op'); return; }
  const doel = { opslag, adres: staat.adres };
  const zelfde = () => opslag === doel.opslag && staat.adres === doel.adres;
  importStap.bezig = true;
  p1.bezig = true; // de P1-meter mag er niet tussendoor schrijven
  $('knop-import-ja').disabled = true;
  const regels = [];
  const terug = {};
  let actief = null;
  try {
    const plan = maakImportPlan(staat.data, metP1Keuze(v.gelezen, v.p1Rijen, p1Keuze()), $('in-vervang').checked);
    const bronTekst = (lijst) => (lijst.length === 1 ? lijst[0] : `${lijst.length} bestanden, ${new Date().toLocaleDateString('nl-NL')}`).slice(0, 200);
    for (const d of Object.values(DRAGERS)) {
      const p = plan[d.naam];
      if (!p || !p.rijen.length) continue;
      let { rijen } = p;
      const uitleg = [];
      if (d.naam === 'stroom') {
        // Temperaturen eerst overnemen van de gasdagen, de rest via Open-Meteo.
        const gasTemp = new Map(staat.data.gas.rijen.filter((g) => g.temp_gem !== null).map((g) => [g.datum, g]));
        rijen = rijen.map((r) => (r.temp_gem === null && gasTemp.has(r.datum)
          ? { ...r, temp_gem: gasTemp.get(r.datum).temp_gem, temp_min: gasTemp.get(r.datum).temp_min, temp_max: gasTemp.get(r.datum).temp_max } : r));
      }
      rijen = controleer(d.naam, await metTemperaturen(rijen, uitleg));
      if (!zelfde()) throw new Error('het adres of de opslag is tijdens het importeren gewisseld');
      const oud = staat.data[d.naam];
      const bron = p.vervangt || !oud.bron ? bronTekst(v.namen[d.naam]) : `${oud.bron.slice(0, 100)} + ${bronTekst(v.namen[d.naam])}`.slice(0, 200);
      actief = d.naam;
      terug[d.naam] = oud;
      await zetDataset(d.naam, rijen, bron);
      actief = null;
      regels.push(`${d.titel} opgeslagen: ${p.nieuw.toLocaleString('nl-NL')} nieuw, ${p.bijgewerkt.toLocaleString('nl-NL')} bijgewerkt. Nu ${aantalDagen(rijen.length)}, van ${datumNL(rijen[0].datum)} t/m ${datumNL(rijen.at(-1).datum)}.`, ...uitleg);
    }
    wisImportStap();
    importStap.terug = { ...doel, data: terug };
    $('knop-import-terug').hidden = false;
    toonBesteDrager(Object.keys(terug).at(-1));
    melding('melding-import', `✓ Import klaar.\n${regels.join('\n')}${v.fouten ? `\nNiet gelukt:\n${v.regels.filter((r) => r.startsWith('✗')).join('\n')}` : ''}`, v.fouten ? 'let-op' : 'ok');
  } catch (fout) {
    if (actief && zelfde()) { staat.data[actief] = terug[actief]; delete terug[actief]; }
    if (zelfde() && Object.keys(terug).length) {
      wisImportStap();
      importStap.terug = { ...doel, data: terug };
      $('knop-import-terug').hidden = false;
    }
    if (zelfde()) toonBesteDrager();
    melding('melding-import', `${regels.length ? `${regels.join('\n')}\n` : ''}Opslaan mislukt: ${fout.message}. ${regels.length ? 'De rest is niet gewijzigd.' : 'Er is niets gewijzigd.'}`, 'fout');
  } finally {
    importStap.bezig = false;
    p1.bezig = false;
    $('knop-import-ja').disabled = false;
  }
  vulP1NaImport();
}

/** Dagen die de P1-meter al had en die nu ontbreken meteen weer aanvullen. */
async function vulP1NaImport() {
  await werkP1Bij({ stil: true });
  tekenOverzicht();
}

/** Zet de gegevens van vóór de laatste import terug (kan tot je de pagina sluit of van adres wisselt). */
async function maakImportOngedaan() {
  const t = importStap.terug;
  if (!t || importStap.bezig || p1.bezig || opslag !== t.opslag || staat.adres !== t.adres) return;
  importStap.bezig = true;
  p1.bezig = true;
  $('knop-import-terug').disabled = true;
  try {
    for (const [drager, ds] of Object.entries(t.data)) {
      const nu = staat.data[drager];
      try { await zetDataset(drager, ds.rijen, ds.bron); } catch (fout) { staat.data[drager] = nu; throw fout; }
    }
    wisImportStap();
    toonBesteDrager();
    melding('melding-import', 'Import ongedaan gemaakt. Je vorige gegevens staan er weer.', 'ok');
  } catch (fout) {
    melding('melding-import', `Ongedaan maken mislukt: ${fout.message}. Probeer het nog eens.`, 'fout');
  } finally {
    importStap.bezig = false;
    p1.bezig = false;
    $('knop-import-terug').disabled = false;
  }
  vulP1NaImport();
}

// ---------- gebeurtenissen ----------
function koppel() {
  for (const t of TABS) $(`tab-${t}`).addEventListener('click', () => kiesTab(t));
  koppelGasprijs();
  koppelKosten();
  koppelSimulatie();
  koppelZon(); // fix-18
  document.addEventListener('click', (e) => {
    const knop = e.target.closest('[data-actie]');
    if (!knop) return;
    if (knop.dataset.actie === 'voorbeeld') laadVoorbeeld();
    if (knop.dataset.actie === 'naar-gegevens') kiesTab('gegevens');
    if (knop.dataset.actie === 'naar-verbruik') { e.preventDefault(); kiesTab('verbruik'); } // fix-32
  });
  $('kies-drager').addEventListener('click', (e) => {
    const knop = e.target.closest('button[data-waarde]');
    if (knop && heeftData(knop.dataset.waarde)) activeer(knop.dataset.waarde);
  });
  segment('kies-metriek', 'metriek');
  $('kies-maand').addEventListener('change', (e) => { staat.maand = Number(e.target.value); tekenMaandtabel(); });
  $('kies-jaar-spreiding').addEventListener('change', (e) => { staat.jaarSpreiding = e.target.value; teken(); });

  // fix-20: P1-meter
  $('knop-p1').addEventListener('click', async () => { p1.recent = null; await werkP1Bij(); tekenOverzicht(); });
  // fix-39: overzicht
  $('in-ov-dag').addEventListener('change', (e) => kiesOvDag(e.target.value));
  $('knop-ov-vorige').addEventListener('click', () => schuifOverzicht(-1));
  $('knop-ov-volgende').addEventListener('click', () => schuifOverzicht(1));
  $('kies-dyn-periode').addEventListener('change', (e) => { dyn.periode = e.target.value; tekenOverzicht(); }); // fix-41
  $('dyn-form').addEventListener('change', bewaarDynForm);
  $('dyn-form').addEventListener('submit', (e) => e.preventDefault());
  $('knop-ov-nu').addEventListener('click', () => { ov.dag = null; tekenOverzicht(); });
  $('kies-ov-soort').addEventListener('click', (e) => kiesOvKnop(e, 'soort', SOORTEN));
  $('kies-ov-dagweergave').addEventListener('click', (e) => kiesOvKnop(e, 'dagweergave', ['uur', 'vermogen']));
  setInterval(verversP1, P1_VERVERS_MS);
  document.addEventListener('visibilitychange', verversP1);

  // fix-36: kiezen -> controleren -> bevestigen
  $('in-csv').addEventListener('change', (e) => {
    const bestanden = [...e.target.files];
    e.target.value = '';
    if (bestanden.length) leesVoorImport(bestanden);
  });
  $('in-vervang').addEventListener('change', toonImportVoorstel);
  $('import-p1').addEventListener('change', toonImportVoorstel); // fix-37
  $('knop-import-ja').addEventListener('click', voerImportUit);
  $('knop-import-nee').addEventListener('click', () => { wisImportStap(); melding('melding-import', 'Import geannuleerd. Er is niets gewijzigd.'); });
  $('knop-import-terug').addEventListener('click', maakImportOngedaan);

  $('knop-backup').addEventListener('click', async () => {
    if (!heeftData('gas') && !heeftData('stroom')) { melding('melding-opslag', 'Er zijn nog geen gegevens om te bewaren.', 'let-op'); return; }
    const blob = await exporteerBackup(opslag, adresNaam());
    const a = el('a');
    a.href = URL.createObjectURL(blob);
    const deel = staat.adressen.length > 1 ? `-${adresNaam().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30)}` : '';
    a.download = `mijnenergie-backup${deel}-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    melding('melding-opslag', 'Backup gedownload. Bewaar het bestand op een veilige plek.', 'ok');
  });

  $('in-backup').addEventListener('change', async (e) => {
    const bestand = e.target.files[0];
    e.target.value = '';
    if (!bestand) return;
    try {
      const backup = await leesBackup(bestand);
      const wanneer = backup.gemaakt ? ` van ${new Date(backup.gemaakt).toLocaleString('nl-NL')}` : '';
      const inhoud = Object.entries(backup.aantallen).map(([d, n]) => `${n} dagen ${d}`).join(' en ');
      // eslint-disable-next-line no-alert
      const vanAdres = backup.adres ? ` (adres "${backup.adres}")` : '';
      const naarAdres = staat.adressen.length > 1 ? ` bij "${adresNaam()}"` : '';
      if ((heeftData('gas') || heeftData('stroom')) && !window.confirm(`Backup${wanneer}${vanAdres} met ${inhoud} terugzetten${naarAdres}? De gegevens die in de backup staan vervangen de huidige gegevens van dit adres.`)) return;
      wisImportStap(); // fix-36
      for (const d of Object.values(DRAGERS)) {
        const ds = backup.datasets[d.dataset];
        if (ds) await zetDataset(d.naam, ds.rijen, ds.bron);
      }
      toonBesteDrager();
      melding('melding-opslag', `Backup teruggezet: ${inhoud}.`, 'ok');
    } catch (fout) {
      melding('melding-opslag', `Terugzetten mislukt: ${fout.message}`, 'fout');
    }
  });

  $('knop-wis').addEventListener('click', async () => {
    // eslint-disable-next-line no-alert
    const waar = opslag.soort === 'firebase' ? 'in je cloudopslag' : 'in deze browser';
    if (!window.confirm(`Alle gegevens van "${adresNaam()}" ${waar} wissen? Dit kan niet ongedaan worden gemaakt. Maak eerst een backup als je ze wilt bewaren.`)) return;
    wisImportStap(); // fix-36
    await opslag.wis();
    for (const d of Object.keys(staat.data)) staat.data[d] = { rijen: [], bron: null, bijgewerkt: null };
    toonBesteDrager();
    melding('melding-opslag', `De gegevens van "${adresNaam()}" zijn gewist.`, 'ok');
  });

  $('knop-inloggen').addEventListener('click', async () => {
    if (!fb) return;
    try { await fb.logIn(); } catch (fout) {
      if (fout.code !== 'auth/popup-closed-by-user') melding('melding-opslag', `Inloggen mislukt: ${fout.message}`, 'fout');
    }
  });
  $('knop-uitloggen').addEventListener('click', async () => {
    if (fb) await fb.logUit();
    melding('melding-opslag', 'Uitgelogd. Je ziet nu de lokale gegevens van deze browser.', 'ok');
  });
  $('knop-lokaal-naar-cloud').addEventListener('click', async () => {
    // fix-10: kopieert alle lokale adressen met hun gegevens; adressen met hetzelfde id worden vervangen.
    const lokaleAdressen = await lokaal.adressen();
    const kopie = [];
    for (const a of lokaleAdressen) {
      lokaal.kiesAdres(a.id);
      const data = (await lokaal.laad()) || {};
      const sets = Object.values(DRAGERS).filter((d) => data[d.dataset]?.rijen?.length);
      if (sets.length) kopie.push({ adres: a, data, sets });
    }
    lokaal.kiesAdres(HOOFDADRES);
    if (!kopie.length) { melding('melding-opslag', 'Er staan geen lokale gegevens in deze browser.', 'let-op'); return; }
    const inhoud = kopie.map((k) => `${k.adres.naam}: ${k.sets.map((d) => `${k.data[d.dataset].rijen.length} dagen ${d.naam}`).join(' en ')}`).join('; ');
    // eslint-disable-next-line no-alert
    if (!window.confirm(`De lokale gegevens (${inhoud}) naar de cloud kopiëren? Ze vervangen de cloudgegevens van dezelfde adressen.`)) return;
    const terug = staat.adres;
    try {
      const lijst = [...staat.adressen];
      for (const k of kopie) if (!lijst.some((a) => a.id === k.adres.id)) lijst.push(k.adres);
      await opslag.bewaarAdressen(lijst);
      for (const k of kopie) {
        opslag.kiesAdres(k.adres.id);
        for (const d of k.sets) {
          await opslag.bewaar(d.dataset, { bron: k.data[d.dataset].bron || 'lokaal', rijen: controleer(d.naam, k.data[d.dataset].rijen) });
        }
      }
      opslag.kiesAdres(terug);
      staat.adressen = await opslag.adressen();
      await wisselAdres(terug);
      melding('melding-opslag', `Naar de cloud gekopieerd: ${inhoud}.`, 'ok');
    } catch (fout) {
      opslag.kiesAdres(terug);
      melding('melding-opslag', `Kopiëren mislukt: ${fout.message}`, 'fout');
    }
  });

  // fix-10: adressen
  $('kies-adres').addEventListener('change', (e) => wisselAdres(e.target.value));
  $('knop-adres-nieuw').addEventListener('click', () => toonNieuwForm(true));
  $('knop-adres-nieuw-annuleer').addEventListener('click', () => toonNieuwForm(false));
  $('adres-nieuw').addEventListener('submit', (e) => { e.preventDefault(); voegAdresToe(); });
  $('knop-temperaturen').addEventListener('click', () => {
    // eslint-disable-next-line no-alert
    if (window.confirm(`Alle temperaturen van "${adresNaam()}" opnieuw ophalen voor ${weerLocatie().naam}? De bestaande temperaturen van dit adres worden vervangen.`)) haalTemperaturenOpnieuw();
  });

  let wacht;
  const alles = () => { teken(); tekenGasprijs(); tekenKosten(); };
  window.addEventListener('resize', () => { clearTimeout(wacht); wacht = setTimeout(alles, 150); });
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', alles);
}

async function start() {
  if ($('versie').textContent === '__VERSIE__') $('versie').textContent = 'lokaal';
  if ($('fix').textContent === '__FIX__') $('fix').textContent = 'lokaal'; // fix-16
  koppel();
  try {
    await laadUitOpslag();
  } catch (fout) {
    toonStatus();
    melding('melding-opslag', fout.message, 'fout');
  }
  await startCloud();
  // fix-9: tarieven voor de uitleg bij het overzicht en het tabblad Gasprijs
  try { prijs.tarieven = await laadTarieven(); tekenOverzicht(); } catch (f) { prijs.fout = f.message; }
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
else start();
