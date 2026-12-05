// fix-3: minimale, veilige lezer voor Excel-bestanden (.xlsx) in de browser.
// Een .xlsx is een zip met XML-bestanden. We pakken alleen uit wat nodig is (werkboek,
// gedeelde teksten, werkbladen) met de ingebouwde DecompressionStream, en lezen de XML met
// DOMParser. Geen externe bibliotheek, geen macro's of formules uitvoeren: alleen celwaarden.

const MAX_BESTAND = 50 * 1024 * 1024;      // 50 MB gecomprimeerd
const MAX_UITGEPAKT = 200 * 1024 * 1024;   // 200 MB uitgepakt (bescherming tegen zip-bommen)
const MAX_RIJEN = 200000;

function u16(d, o) { return d.getUint16(o, true); }
function u32(d, o) { return d.getUint32(o, true); }

/** Leest de inhoudsopgave van een zip (central directory). */
function zipInhoud(buf) {
  const d = new DataView(buf);
  let eocd = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 65557); i--) {
    if (u32(d, i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('Dit is geen geldig Excel-bestand (.xlsx).');
  const aantal = u16(d, eocd + 10);
  let p = u32(d, eocd + 16);
  const items = new Map();
  const dec = new TextDecoder();
  for (let n = 0; n < aantal; n++) {
    if (u32(d, p) !== 0x02014b50) throw new Error('Excel-bestand is beschadigd.');
    const methode = u16(d, p + 10);
    const gecomprimeerd = u32(d, p + 20);
    const grootte = u32(d, p + 24);
    const naamLen = u16(d, p + 28);
    const extraLen = u16(d, p + 30);
    const commLen = u16(d, p + 32);
    const lokaal = u32(d, p + 42);
    const naam = dec.decode(new Uint8Array(buf, p + 46, naamLen));
    items.set(naam, { methode, gecomprimeerd, grootte, lokaal });
    p += 46 + naamLen + extraLen + commLen;
  }
  return items;
}

async function pakUit(buf, item, budget) {
  const d = new DataView(buf);
  const p = item.lokaal;
  if (u32(d, p) !== 0x04034b50) throw new Error('Excel-bestand is beschadigd.');
  const start = p + 30 + u16(d, p + 26) + u16(d, p + 28);
  const data = new Uint8Array(buf, start, item.gecomprimeerd);
  if (item.methode === 0) return data;
  if (item.methode !== 8) throw new Error('Onbekende compressie in Excel-bestand.');
  if (typeof DecompressionStream === 'undefined') throw new Error('Deze browser kan geen Excel-bestanden uitpakken. Gebruik een recente Chrome, Edge, Firefox of Safari.');
  const stroom = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  const lezer = stroom.getReader();
  const delen = [];
  let totaal = 0;
  for (;;) {
    const { done, value } = await lezer.read();
    if (done) break;
    totaal += value.byteLength;
    budget.gebruikt += value.byteLength;
    if (budget.gebruikt > MAX_UITGEPAKT) { await lezer.cancel(); throw new Error('Excel-bestand is uitgepakt te groot.'); }
    delen.push(value);
  }
  const uit = new Uint8Array(totaal);
  let o = 0;
  for (const deel of delen) { uit.set(deel, o); o += deel.byteLength; }
  return uit;
}

function xml(bytes) {
  const doc = new DOMParser().parseFromString(new TextDecoder().decode(bytes), 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new Error('Excel-bestand bevat ongeldige XML.');
  return doc;
}

// Elementen zoeken zonder op namespace-prefixen te letten.
const alle = (node, naam) => Array.from(node.getElementsByTagNameNS('*', naam));

function kolomIndex(ref) {
  let n = 0;
  for (const c of ref.replace(/\d+/g, '')) n = n * 26 + (c.charCodeAt(0) - 64);
  return n - 1;
}

function tekstVan(node) {
  return alle(node, 't').map((t) => t.textContent).join('');
}

/**
 * Leest een .xlsx-bestand. Geeft een lijst werkbladen: [{ naam, rijen: [[waarde, ...], ...] }].
 * Waarden zijn tekst of getal (datums blijven Excel-serienummers; zie excelDatum()).
 */
export async function leesXlsx(bestand) {
  if (bestand.size > MAX_BESTAND) throw new Error('Excel-bestand is groter dan 50 MB.');
  const buf = await bestand.arrayBuffer();
  const items = zipInhoud(buf);
  const budget = { gebruikt: 0 };
  const lees = async (pad) => (items.has(pad) ? xml(await pakUit(buf, items.get(pad), budget)) : null);

  const werkboek = await lees('xl/workbook.xml');
  if (!werkboek) throw new Error('Dit is geen Excel-werkboek (.xlsx). Oude .xls-bestanden worden niet ondersteund; sla ze in Excel op als .xlsx of .csv.');
  const relaties = await lees('xl/_rels/workbook.xml.rels');
  const doelen = new Map();
  if (relaties) for (const r of alle(relaties, 'Relationship')) doelen.set(r.getAttribute('Id'), r.getAttribute('Target'));

  const gedeeld = [];
  const sst = await lees('xl/sharedStrings.xml');
  if (sst) for (const si of alle(sst, 'si')) gedeeld.push(tekstVan(si));

  const bladen = [];
  let rijTeller = 0;
  for (const blad of alle(werkboek, 'sheet')) {
    const rid = blad.getAttribute('r:id') || blad.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
    let doel = doelen.get(rid) || '';
    doel = doel.startsWith('/') ? doel.slice(1) : `xl/${doel}`;
    doel = doel.replace(/\/\.\//g, '/');
    const doc = await lees(doel);
    if (!doc) continue;
    const rijen = [];
    for (const rij of alle(doc, 'row')) {
      if (++rijTeller > MAX_RIJEN) throw new Error('Excel-bestand heeft te veel regels.');
      const r = Number(rij.getAttribute('r')) - 1;
      const cellen = [];
      for (const c of alle(rij, 'c')) {
        const ref = c.getAttribute('r');
        const i = ref ? kolomIndex(ref) : cellen.length;
        if (i > 200) continue;
        const type = c.getAttribute('t');
        const v = alle(c, 'v')[0];
        let waarde = null;
        if (type === 's') waarde = v ? gedeeld[Number(v.textContent)] ?? null : null;
        else if (type === 'inlineStr') waarde = tekstVan(c);
        else if (type === 'str' || type === 'e') waarde = v ? v.textContent : null;
        else if (type === 'b') waarde = v ? v.textContent === '1' : null;
        else if (v) { const n = Number(v.textContent); waarde = Number.isFinite(n) ? n : v.textContent; }
        cellen[i] = waarde;
      }
      rijen[Number.isFinite(r) && r >= 0 ? r : rijen.length] = cellen;
    }
    bladen.push({ naam: blad.getAttribute('name') || `Blad ${bladen.length + 1}`, rijen: Array.from(rijen, (x) => x || []) });
  }
  if (!bladen.length) throw new Error('Geen werkbladen gevonden in het Excel-bestand.');
  return bladen;
}

/** Excel-serienummer (dagen sinds 30-12-1899) naar {datum: 'JJJJ-MM-DD', uur}. */
export function excelDatum(serie) {
  const ms = Math.round((serie - 25569) * 86400000);
  const d = new Date(ms);
  return { datum: d.toISOString().slice(0, 10), uur: d.getUTCHours() };
}
