// fix-41: contractStaven: kosten per maand met je huidige contract (grijs) en dynamisch.
// fix-39: uurStaven en overzichtStaven tonen het vorige jaar als grijze staaf ernaast; tempLijnen (dit en vorig jaar);
//         periodeGrafiek vervallen (het overzicht toont verbruik en temperatuur).
// fix-35: vermogenLijn (watt per kwartier) en overzichtStaven (week, maand, jaar) voor de P1-kaart.
// fix-32: uurStaven: een lopend uur (r.lopend = tekst) krijgt een lichtere staaf en een regel in de tooltip.
// fix-29: stroomprijs per uur (staven, huidig uur gemarkeerd, negatieve prijzen omlaag).
// fix-22: zonStaven toont ook laden en ontladen van een thuisbatterij.
// fix-20: staven per uur voor één dag uit de P1-meter (afname omhoog, teruglevering omlaag).
// fix-18: kosten simulatie warmtepomp gesplitst in gas en stroom (kleur); gestapelde staven voor zonnepanelen (van het net, direct gebruikt, teruggeleverd) per uur of per maand.
// fix-17: grafieken voor het tabblad Simulatie (kosten nu en met warmtepomp, terugverdienen).
// fix-9: prijsgrafieken voor het tabblad Gasprijs; tijd-as gedeeld via tijdAs().
// fix-7: maandletter (j f m a m j j a s o n d) in elke staaf bij de weergave per maand.
// fix-6: labels (eenheid, naam) volgen de gekozen energiedrager via zetDrager().
// fix-1: grafieken voor het tabblad Verbruik (d3, lokaal meegeleverd in app/vendor).
// Ontwerpregels: één y-as per grafiek (verbruik en temperatuur in twee gestapelde panelen
// met dezelfde tijd-as), dunne markeringen, rustige assen, tooltip bij hover.
/* global d3 */

const MAANDEN_KORT = ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
const nl = d3.formatLocale({ decimal: ',', thousands: '.', grouping: [3], currency: ['€ ', ''] });
export const fmt = {
  m3: (v) => (v === null ? '—' : nl.format(',.1f')(v)),
  m3Heel: (v) => (v === null ? '—' : nl.format(',.0f')(v)),
  euro: (v) => (v === null ? '—' : nl.format(Math.abs(v) < 100 ? '$,.2f' : '$,.0f')(v)),
  temp: (v) => (v === null ? '—' : `${nl.format('.1f')(v)} °C`),
  gd: (v) => (v === null ? '—' : nl.format(',.0f')(v)),
  eff: (v) => (v === null ? '—' : nl.format('.3f')(v)),
  jaren: (v) => (v === null ? '—' : nl.format('.1f')(v)), // fix-17
  pct: (v) => (v === null ? '—' : `${v > 0 ? '+' : ''}${nl.format('.1f')(v)}%`),
};

let drager = { titel: 'Gas', verbruik: 'Gasverbruik', eenheid: 'm³', deel: ['dag', 'nacht'] };
/** Stelt in voor welke energiedrager de grafieken tekenen (labels en eenheid). */
export function zetDrager(info) { drager = info; }

const css = (naam) => getComputedStyle(document.documentElement).getPropertyValue(naam).trim();

/** Vaste kleur per jaar: de kleur hoort bij het jaar, niet bij de positie in een filter. */
export function jaarKleur(jaar, eersteJaar) {
  const slot = ((jaar - eersteJaar) % 8) + 1;
  return css(`--serie-${slot}`);
}

export function periodeLabel(sleutel, soort) {
  if (soort === 'maand') { const [j, m] = sleutel.split('-'); return `${MAANDEN_KORT[Number(m) - 1]} ${j}`; }
  if (soort === 'week') { const [j, w] = sleutel.split('-W'); return `week ${Number(w)} ${j}`; }
  if (soort === 'dag') return new Date(`${sleutel}T12:00:00Z`).toLocaleDateString('nl-NL', { day: 'numeric', month: 'short', year: 'numeric' });
  return sleutel;
}

// ---------- tooltip ----------
let tip;
function tooltip() {
  if (!tip) tip = d3.select('body').append('div').attr('class', 'tip').attr('role', 'status').style('opacity', 0);
  return tip;
}
function toonTip(event, regels) {
  const t = tooltip().style('opacity', 1);
  t.selectAll('*').remove();
  regels.forEach(([label, waarde], i) => {
    const r = t.append('div').attr('class', i === 0 ? 'tip-kop' : 'tip-regel');
    r.append('span').text(label);
    if (waarde !== undefined) r.append('b').text(waarde);
  });
  const { innerWidth } = window;
  const x = event.pageX + 14;
  const breedte = t.node().offsetWidth;
  t.style('left', `${x + breedte > innerWidth - 8 ? event.pageX - breedte - 14 : x}px`)
    .style('top', `${event.pageY + 14}px`);
}
function verbergTip() { tooltip().style('opacity', 0); }

function maat(container, hoogte) {
  const breedte = Math.max(320, container.clientWidth || 640);
  return { breedte, hoogte };
}

function leeg(container, tekst) {
  d3.select(container).selectAll('*').remove();
  d3.select(container).append('p').attr('class', 'muted').text(tekst);
}

/** Tijd-as: hooguit ~10 labels, met het jaartal bij de eerste tick en bij een jaarwissel. */
function tijdAs(rijen, soort, breedte) {
  const stap = Math.max(1, Math.ceil(rijen.length / Math.max(2, Math.floor(breedte / 90))));
  const tickWaarden = rijen.filter((_, i) => i % stap === 0).map((r) => r.sleutel);
  const kortLabel = (k) => {
    if (soort === 'dag') {
      const i = tickWaarden.indexOf(k);
      const nieuwJaar = i === 0 || tickWaarden[i - 1].slice(0, 4) !== k.slice(0, 4);
      return `${Number(k.slice(8))} ${MAANDEN_KORT[Number(k.slice(5, 7)) - 1]}${nieuwJaar ? ` '${k.slice(2, 4)}` : ''}`;
    }
    if (soort === 'maand') {
      // jaartal tonen bij de eerste tick en zodra het jaar wisselt
      const [j, mm] = k.split('-'); const i = tickWaarden.indexOf(k);
      const nieuwJaar = i === 0 || tickWaarden[i - 1].slice(0, 4) !== j;
      return nieuwJaar ? `${MAANDEN_KORT[Number(mm) - 1]} '${j.slice(2)}` : MAANDEN_KORT[Number(mm) - 1];
    }
    if (soort === 'week') return k.replace(/^\d{2}(\d{2})-W/, "'$1 w");
    return k;
  };

  return { tickWaarden, kortLabel };
}

const METRIEK = {
  m3: { titel: null, fmt: fmt.m3 },
  m3_per_graaddag: { titel: 'm³ per graaddag', fmt: fmt.eff },
  temp_gem: { titel: 'Gem. temp. (°C)', fmt: fmt.temp },
  euro: { titel: '€ (marktprijs)', fmt: fmt.euro },
};

/** Elke lijn is een jaar; x = kalendermaand. */
export function maandLijnen(container, permaand, metriek, eersteJaar, minDagen) {
  const root = d3.select(container);
  root.selectAll('*').remove();
  const bruikbaar = permaand.filter((r) => r.dagen >= minDagen && r[metriek] !== null);
  if (!bruikbaar.length) { leeg(container, 'Geen gegevens voor deze maatstaf.'); return []; }
  const jaren = d3.groups(bruikbaar, (r) => r.jaar);
  const { breedte } = maat(container);
  const hoogte = 300; const m = { l: 56, r: 16, t: 14, b: 28 };
  const svg = root.append('svg').attr('viewBox', `0 0 ${breedte} ${hoogte}`).attr('width', '100%')
    .attr('role', 'img').attr('aria-label', `${METRIEK[metriek].titel || drager.eenheid} per maand, per jaar`);
  const x = d3.scalePoint().domain(d3.range(1, 13)).range([m.l, breedte - m.r]).padding(0.3);
  const ext = d3.extent(bruikbaar, (r) => r[metriek]);
  const y = d3.scaleLinear().domain([Math.min(0, ext[0]), ext[1]]).nice().range([hoogte - m.b, m.t]);
  svg.append('g').attr('class', 'as as-y').attr('transform', `translate(${m.l},0)`)
    .call(d3.axisLeft(y).ticks(5).tickSize(-(breedte - m.l - m.r)).tickFormat(metriek === 'm3_per_graaddag' ? nl.format('.2f') : nl.format(',.0f')))
    .call((g) => g.select('.domain').remove());
  svg.append('g').attr('class', 'as as-x').attr('transform', `translate(0,${hoogte - m.b})`)
    .call(d3.axisBottom(x).tickFormat((mm) => MAANDEN_KORT[mm - 1]).tickSizeOuter(0));
  svg.append('text').attr('class', 'as-titel').attr('x', m.l).attr('y', m.t - 4).text(METRIEK[metriek].titel || drager.eenheid);

  for (const [jaar, rijen] of jaren) {
    const kleur = jaarKleur(jaar, eersteJaar);
    rijen.sort((a, b) => a.maand - b.maand);
    svg.append('path').datum(rijen).attr('class', 'lijn').style('stroke', kleur)
      .attr('d', d3.line().defined((_, i, arr) => true).x((r) => x(r.maand)).y((r) => y(r[metriek])));
    svg.append('g').selectAll('circle').data(rijen).join('circle')
      .attr('class', 'punt').attr('r', 4).attr('cx', (r) => x(r.maand)).attr('cy', (r) => y(r[metriek]))
      .style('fill', kleur);
  }
  // hover per maand: alle jaren onder elkaar
  const perMaand = d3.group(bruikbaar, (r) => r.maand);
  svg.append('g').selectAll('rect').data(d3.range(1, 13)).join('rect')
    .attr('class', 'raak').attr('x', (mm) => x(mm) - x.step() / 2).attr('width', x.step())
    .attr('y', m.t).attr('height', hoogte - m.t - m.b)
    .on('mousemove', (event, mm) => {
      const rijen = (perMaand.get(mm) || []).slice().sort((a, b) => a.jaar - b.jaar);
      toonTip(event, [[MAANDEN_KORT[mm - 1]], ...rijen.map((r) => [String(r.jaar), METRIEK[metriek].fmt(r[metriek])])]);
    })
    .on('mouseleave', verbergTip);
  return jaren.map(([j]) => j);
}

/** Spreiding: elke stip een dag. Gekozen jaar in kleur, de rest grijs. */
export function spreiding(container, dagen, gekozenJaar) {
  const root = d3.select(container);
  root.selectAll('*').remove();
  const punten = dagen.filter((d) => d.temp_gem !== null && d.m3 !== null);
  if (!punten.length) { leeg(container, 'Geen temperatuurgegevens in je bestand.'); return; }
  const { breedte } = maat(container);
  const hoogte = 300; const m = { l: 48, r: 16, t: 14, b: 34 };
  const svg = root.append('svg').attr('viewBox', `0 0 ${breedte} ${hoogte}`).attr('width', '100%')
    .attr('role', 'img').attr('aria-label', `${drager.verbruik} per dag tegen gemiddelde buitentemperatuur`);
  const x = d3.scaleLinear().domain(d3.extent(punten, (d) => d.temp_gem)).nice().range([m.l, breedte - m.r]);
  const y = d3.scaleLinear().domain([0, d3.max(punten, (d) => d.m3)]).nice().range([hoogte - m.b, m.t]);
  svg.append('g').attr('class', 'as as-y').attr('transform', `translate(${m.l},0)`)
    .call(d3.axisLeft(y).ticks(5).tickSize(-(breedte - m.l - m.r))).call((g) => g.select('.domain').remove());
  svg.append('g').attr('class', 'as as-x').attr('transform', `translate(0,${hoogte - m.b})`)
    .call(d3.axisBottom(x).ticks(8).tickFormat((v) => `${v}°`).tickSizeOuter(0));
  svg.append('text').attr('class', 'as-titel').attr('x', m.l).attr('y', m.t - 4).text(`${drager.eenheid} per dag`);
  svg.append('text').attr('class', 'as-titel').attr('x', breedte - m.r).attr('y', hoogte - 4)
    .attr('text-anchor', 'end').text('gemiddelde buitentemperatuur');

  const gesorteerd = punten.slice().sort((a, b) => (a.jaar === gekozenJaar) - (b.jaar === gekozenJaar));
  svg.append('g').selectAll('circle').data(gesorteerd).join('circle')
    .attr('class', (d) => (gekozenJaar && d.jaar === gekozenJaar ? 'stip gekozen' : 'stip'))
    .attr('r', 3.5).attr('cx', (d) => x(d.temp_gem)).attr('cy', (d) => y(d.m3))
    .on('mousemove', (event, d) => toonTip(event, [[periodeLabel(d.datum, 'dag')], [drager.titel, `${fmt.m3(d.m3)} ${drager.eenheid}`], ['Gem. temp.', fmt.temp(d.temp_gem)]]))
    .on('mouseleave', verbergTip);
}

// ---------- fix-9: Gasprijs ----------
const fmtPrijs = (v) => (v === null || v === undefined ? '—' : nl.format('$,.3f')(v));
export const fmtM3Prijs = (v) => `${fmtPrijs(v)}/m³`;

/**
 * Lijnen in €/m³ per periode (één y-as, zelfde eenheid). reeksen: [{veld, label, kleur (CSS-variabele), streep}].
 * tipRegels(d) geeft de regels voor de tooltip. Labels staan direct aan het eind van elke lijn.
 */
export function prijsLijnen(container, rijen, soort, reeksen, { hoogte: h = 260, tipRegels, aria } = {}) {
  const root = d3.select(container);
  root.selectAll('*').remove();
  if (!rijen.length) { leeg(container, 'Geen gegevens met kosten voor deze selectie.'); return; }
  const { breedte } = maat(container);
  const smal = breedte < 520;
  const m = { l: 52, r: smal ? 12 : 92, t: 14, b: 28 };
  const svg = root.append('svg').attr('viewBox', `0 0 ${breedte} ${h}`).attr('width', '100%')
    .attr('role', 'img').attr('aria-label', aria || `Prijs per ${soort}`);
  const x = d3.scalePoint().domain(rijen.map((r) => r.sleutel)).range([m.l + 6, breedte - m.r - 6]);
  const waarden = rijen.flatMap((r) => reeksen.map((s) => r[s.veld])).filter((v) => v !== null && Number.isFinite(v));
  const y = d3.scaleLinear().domain([Math.min(0, d3.min(waarden)), d3.max(waarden) || 1]).nice().range([h - m.b, m.t]);

  svg.append('g').attr('class', 'as as-y').attr('transform', `translate(${m.l},0)`)
    .call(d3.axisLeft(y).ticks(5).tickSize(-(breedte - m.l - m.r)).tickFormat((v) => nl.format('$,.2f')(v)))
    .call((g) => g.select('.domain').remove());
  svg.append('text').attr('class', 'as-titel').attr('x', m.l).attr('y', m.t - 4).text('€ per m³');

  const { tickWaarden, kortLabel } = tijdAs(rijen, soort, breedte);
  svg.append('g').attr('class', 'as as-x').attr('transform', `translate(0,${h - m.b})`)
    .call(d3.axisBottom(x).tickValues(tickWaarden).tickFormat(kortLabel).tickSizeOuter(0));

  const metPunten = rijen.length <= 40;
  for (const s of reeksen) {
    const kleur = css(s.kleur);
    svg.append('path').datum(rijen).attr('class', `lijn${s.streep ? ' streep' : ''}`).style('stroke', kleur)
      .attr('d', d3.line().defined((d) => d[s.veld] !== null).x((d) => x(d.sleutel)).y((d) => y(d[s.veld])));
    if (metPunten) {
      svg.append('g').selectAll('circle').data(rijen.filter((d) => d[s.veld] !== null)).join('circle')
        .attr('class', 'punt').attr('r', 4).style('fill', kleur)
        .attr('cx', (d) => x(d.sleutel)).attr('cy', (d) => y(d[s.veld]));
    }
  }
  // directe labels rechts van het laatste punt (niet op smalle schermen: daar staat de legenda)
  if (!smal) {
    const laatste = rijen[rijen.length - 1];
    const labels = reeksen.filter((s) => laatste[s.veld] !== null)
      .map((s) => ({ s, y: y(laatste[s.veld]) })).sort((a, b) => a.y - b.y);
    for (let i = 1; i < labels.length; i++) labels[i].y = Math.max(labels[i].y, labels[i - 1].y + 14);
    svg.append('g').selectAll('text').data(labels).join('text').attr('class', 'lijn-label')
      .attr('x', x(laatste.sleutel) + 10).attr('y', (d) => d.y + 4).text((d) => d.s.label);
  }

  // hover
  const lijn = svg.append('line').attr('class', 'hover-lijn').attr('y1', m.t).attr('y2', h - m.b).style('opacity', 0);
  const stap = rijen.length > 1 ? x.step() : breedte - m.l - m.r;
  svg.append('g').selectAll('rect').data(rijen).join('rect').attr('class', 'raak')
    .attr('x', (d) => x(d.sleutel) - stap / 2).attr('width', stap).attr('y', m.t).attr('height', h - m.t - m.b)
    .on('mousemove', (event, d) => {
      lijn.attr('x1', x(d.sleutel)).attr('x2', x(d.sleutel)).style('opacity', 1);
      toonTip(event, [[periodeLabel(d.sleutel, soort)], ...(tipRegels ? tipRegels(d) : reeksen.map((s) => [s.label, fmtM3Prijs(d[s.veld])]))]);
    })
    .on('mouseleave', () => { lijn.style('opacity', 0); verbergTip(); });
}

/** Voordeel per periode in euro's: staven vanaf nul, groen = dynamisch goedkoper, rood = duurder. */
export function voordeelStaven(container, rijen, soort) {
  const root = d3.select(container);
  root.selectAll('*').remove();
  if (!rijen.length) { leeg(container, 'Geen gegevens met kosten voor deze selectie.'); return; }
  const { breedte } = maat(container);
  const h = 200;
  const m = { l: 52, r: 12, t: 14, b: 28 };
  const svg = root.append('svg').attr('viewBox', `0 0 ${breedte} ${h}`).attr('width', '100%')
    .attr('role', 'img').attr('aria-label', `Voordeel ten opzichte van vast per ${soort}`);
  const x = d3.scaleBand().domain(rijen.map((r) => r.sleutel)).range([m.l, breedte - m.r])
    .paddingInner(rijen.length > 120 ? 0 : 0.2);
  const ext = d3.extent(rijen, (r) => r.voordeel);
  const y = d3.scaleLinear().domain([Math.min(0, ext[0]), Math.max(0, ext[1])]).nice().range([h - m.b, m.t]);
  svg.append('g').attr('class', 'as as-y').attr('transform', `translate(${m.l},0)`)
    .call(d3.axisLeft(y).ticks(4).tickSize(-(breedte - m.l - m.r)).tickFormat((v) => nl.format('$,.0f')(v)))
    .call((g) => g.select('.domain').remove());
  svg.append('text').attr('class', 'as-titel').attr('x', m.l).attr('y', m.t - 4).text('€');
  const bw = x.bandwidth(); const rr = Math.min(4, bw / 2);
  svg.append('g').selectAll('path').data(rijen).join('path')
    .attr('class', (d) => `balk ${d.voordeel >= 0 ? 'plus' : 'min'}`)
    .attr('d', (d) => {
      const x0 = x(d.sleutel); const y0 = y(0); const y1 = y(d.voordeel);
      const hh = Math.abs(y0 - y1); const r = Math.min(rr, hh); const s = y1 < y0 ? 1 : -1;
      return `M${x0},${y0}V${y1 + s * r}Q${x0},${y1} ${x0 + r},${y1}H${x0 + bw - r}Q${x0 + bw},${y1} ${x0 + bw},${y1 + s * r}V${y0}Z`;
    });
  svg.append('line').attr('class', 'nul-lijn').attr('x1', m.l).attr('x2', breedte - m.r).attr('y1', y(0)).attr('y2', y(0));
  const { tickWaarden, kortLabel } = tijdAs(rijen, soort, breedte);
  svg.append('g').attr('class', 'as as-x').attr('transform', `translate(0,${h - m.b})`)
    .call(d3.axisBottom(x).tickValues(tickWaarden).tickFormat(kortLabel).tickSizeOuter(0))
    .call((g) => g.select('.domain').remove());
  const markering = svg.append('rect').attr('class', 'hover-kolom').attr('y', m.t)
    .attr('height', h - m.t - m.b).attr('width', Math.max(1, bw)).style('opacity', 0);
  svg.append('g').selectAll('rect').data(rijen).join('rect').attr('class', 'raak')
    .attr('x', (d) => x(d.sleutel) - x.step() * x.paddingInner() / 2).attr('width', x.step())
    .attr('y', m.t).attr('height', h - m.t - m.b)
    .on('mousemove', (event, d) => {
      markering.attr('x', x(d.sleutel)).style('opacity', 1);
      toonTip(event, [[periodeLabel(d.sleutel, soort)],
        [d.voordeel >= 0 ? 'Voordeel dynamisch' : 'Nadeel dynamisch', fmt.euro(Math.abs(d.voordeel))],
        ['Jouw prijs', fmtM3Prijs(d.jouw)], ['Vast tarief', fmtM3Prijs(d.vast)], ['Verbruik', `${fmt.m3(d.m3)} m³`]]);
    })
    .on('mouseleave', () => { markering.style('opacity', 0); verbergTip(); });
}

// ---------- fix-14: Kosten ----------
/**
 * Gestapelde staven per maand (onderdelen in vaste volgorde; negatieve onderdelen onder de nul)
 * met een stippellijn voor de kosten bij een vast tarief. Eén y-as in euro's.
 */
export function kostenStaven(container, rijen, onderdelen, { metVast = true } = {}) {
  const root = d3.select(container);
  root.selectAll('*').remove();
  if (!rijen.length) { leeg(container, 'Geen gegevens voor deze selectie.'); return; }
  const { breedte } = maat(container);
  const h = 300;
  const m = { l: 56, r: 12, t: 16, b: 28 };
  const svg = root.append('svg').attr('viewBox', `0 0 ${breedte} ${h}`).attr('width', '100%')
    .attr('role', 'img').attr('aria-label', 'Kosten per maand, opgebouwd uit onderdelen');
  const velden = onderdelen.map((o) => o.veld);
  const reeks = d3.stack().keys(velden).offset(d3.stackOffsetDiverging)(rijen);
  const x = d3.scaleBand().domain(rijen.map((r) => r.sleutel)).range([m.l, breedte - m.r]).paddingInner(0.2);
  const laag = Math.min(0, d3.min(reeks, (s) => d3.min(s, (p) => p[0])));
  const hoog = Math.max(d3.max(reeks, (s) => d3.max(s, (p) => p[1])), metVast ? d3.max(rijen, (r) => r.vastTotaal) : 0);
  const y = d3.scaleLinear().domain([laag, hoog || 1]).nice().range([h - m.b, m.t]);
  svg.append('g').attr('class', 'as as-y').attr('transform', `translate(${m.l},0)`)
    .call(d3.axisLeft(y).ticks(5).tickSize(-(breedte - m.l - m.r)).tickFormat((v) => nl.format('$,.0f')(v)))
    .call((g) => g.select('.domain').remove());
  svg.append('text').attr('class', 'as-titel').attr('x', m.l).attr('y', m.t - 5).text('€ per maand');
  const bw = x.bandwidth();
  const kleur = Object.fromEntries(onderdelen.map((o) => [o.veld, css(o.kleur)]));
  // 2px ruimte tussen segmenten in de kleur van het paneel
  svg.append('g').selectAll('g').data(reeks).join('g').attr('fill', (s) => kleur[s.key])
    .selectAll('rect').data((s) => s.filter((p) => Math.abs(y(p[0]) - y(p[1])) > 0.5)).join('rect')
    .attr('class', 'segment')
    .attr('x', (p) => x(p.data.sleutel)).attr('width', bw)
    .attr('y', (p) => Math.min(y(p[0]), y(p[1]))).attr('height', (p) => Math.abs(y(p[0]) - y(p[1])));
  svg.append('line').attr('class', 'nul-lijn').attr('x1', m.l).attr('x2', breedte - m.r).attr('y1', y(0)).attr('y2', y(0));
  if (metVast) {
    const midden = (r) => x(r.sleutel) + bw / 2;
    svg.append('path').datum(rijen).attr('class', 'lijn vast-lijn')
      .attr('d', d3.line().x(midden).y((r) => y(r.vastTotaal)));
    svg.append('g').selectAll('circle').data(rijen).join('circle').attr('class', 'vast-punt')
      .attr('r', 4).attr('cx', midden).attr('cy', (r) => y(r.vastTotaal));
  }
  const { tickWaarden, kortLabel } = tijdAs(rijen, 'maand', breedte);
  svg.append('g').attr('class', 'as as-x').attr('transform', `translate(0,${h - m.b})`)
    .call(d3.axisBottom(x).tickValues(tickWaarden).tickFormat(kortLabel).tickSizeOuter(0))
    .call((g) => g.select('.domain').remove());
  const markering = svg.append('rect').attr('class', 'hover-kolom').attr('y', m.t)
    .attr('height', h - m.t - m.b).attr('width', bw).style('opacity', 0);
  svg.append('g').selectAll('rect').data(rijen).join('rect').attr('class', 'raak')
    .attr('x', (r) => x(r.sleutel) - x.step() * x.paddingInner() / 2).attr('width', x.step())
    .attr('y', m.t).attr('height', h - m.t - m.b)
    .on('mousemove', (event, r) => {
      markering.attr('x', x(r.sleutel)).style('opacity', 1);
      const regels = [[periodeLabel(r.sleutel, 'maand')]];
      for (const o of onderdelen) if (Math.abs(r[o.veld]) >= 0.005) regels.push([o.kort, fmt.euro(r[o.veld])]);
      regels.push(['Totaal', fmt.euro(r.totaal)]);
      if (metVast) regels.push(['Bij vast tarief', fmt.euro(r.vastTotaal)]);
      if (!r.volledig) regels.push(['Dagen met data', String(r.dagen)]);
      toonTip(event, regels);
    })
    .on('mouseleave', () => { markering.style('opacity', 0); verbergTip(); });
}

// ---------- fix-17: Simulatie ----------
/** Twee staven per maand: kosten nu en met warmtepomp. Eén y-as in euro's. */
export function simulatieStaven(container, rijen) {
  const root = d3.select(container);
  root.selectAll('*').remove();
  if (!rijen.length) { leeg(container, 'Geen gegevens voor deze periode.'); return; }
  const { breedte } = maat(container);
  const h = 260;
  const m = { l: 56, r: 12, t: 16, b: 28 };
  const svg = root.append('svg').attr('viewBox', `0 0 ${breedte} ${h}`).attr('width', '100%')
    .attr('role', 'img').attr('aria-label', 'Kosten per maand nu en met hybride warmtepomp');
  const x = d3.scaleBand().domain(rijen.map((r) => r.sleutel)).range([m.l, breedte - m.r]).paddingInner(0.25);
  const sub = d3.scaleBand().domain(['nu', 'nieuw']).range([0, x.bandwidth()]).paddingInner(0.12);
  // fix-18: elke staaf gesplitst in gas (onder) en stroom (erboven; negatief, bijv. door de vermindering energiebelasting, onder de nul).
  const delen = (r, veld) => { const gas = veld === 'nu' ? r.gasNu : r.gasNieuw; return { gas, stroom: r[veld] - gas }; };
  const laag = Math.min(0, d3.min(rijen, (r) => Math.min(delen(r, 'nu').stroom, delen(r, 'nieuw').stroom)));
  const hoog = d3.max(rijen, (r) => Math.max(...['nu', 'nieuw'].map((v) => { const d = delen(r, v); return d.gas + Math.max(0, d.stroom); })));
  const y = d3.scaleLinear().domain([laag, hoog || 1]).nice().range([h - m.b, m.t]);
  svg.append('g').attr('class', 'as as-y').attr('transform', `translate(${m.l},0)`)
    .call(d3.axisLeft(y).ticks(5).tickSize(-(breedte - m.l - m.r)).tickFormat((v) => nl.format('$,.0f')(v)))
    .call((g) => g.select('.domain').remove());
  svg.append('text').attr('class', 'as-titel').attr('x', m.l).attr('y', m.t - 5).text('€ per maand');
  const bw = sub.bandwidth();
  const segmenten = [];
  for (const r of rijen) {
    for (const veld of ['nu', 'nieuw']) {
      const { gas, stroom } = delen(r, veld);
      const x0 = x(r.sleutel) + sub(veld);
      segmenten.push({ x0, van: 0, tot: Math.max(0, gas), klasse: `sim-gas sim-${veld}` });
      segmenten.push({ x0, van: stroom >= 0 ? Math.max(0, gas) : stroom, tot: stroom >= 0 ? Math.max(0, gas) + stroom : 0, klasse: `sim-stroom sim-${veld}` });
    }
  }
  svg.append('g').selectAll('rect').data(segmenten.filter((g) => Math.abs(y(g.van) - y(g.tot)) > 0.5)).join('rect')
    .attr('class', (g) => `segment ${g.klasse}`)
    .attr('x', (g) => g.x0).attr('width', bw)
    .attr('y', (g) => y(g.tot)).attr('height', (g) => y(g.van) - y(g.tot));
  svg.append('line').attr('class', 'nul-lijn').attr('x1', m.l).attr('x2', breedte - m.r).attr('y1', y(0)).attr('y2', y(0));
  const { tickWaarden, kortLabel } = tijdAs(rijen, 'maand', breedte);
  svg.append('g').attr('class', 'as as-x').attr('transform', `translate(0,${h - m.b})`)
    .call(d3.axisBottom(x).tickValues(tickWaarden).tickFormat(kortLabel).tickSizeOuter(0))
    .call((g) => g.select('.domain').remove());
  const markering = svg.append('rect').attr('class', 'hover-kolom').attr('y', m.t)
    .attr('height', h - m.t - m.b).attr('width', x.bandwidth()).style('opacity', 0);
  svg.append('g').selectAll('rect').data(rijen).join('rect').attr('class', 'raak')
    .attr('x', (r) => x(r.sleutel) - x.step() * x.paddingInner() / 2).attr('width', x.step())
    .attr('y', m.t).attr('height', h - m.t - m.b)
    .on('mousemove', (event, r) => {
      markering.attr('x', x(r.sleutel)).style('opacity', 1);
      toonTip(event, [[periodeLabel(r.sleutel, 'maand')], ['Nu', `${fmt.euro(r.nu)} (gas ${fmt.euro(r.gasNu)}, stroom ${fmt.euro(r.nu - r.gasNu)})`],
        ['Met warmtepomp', `${fmt.euro(r.nieuw)} (gas ${fmt.euro(r.gasNieuw)}, stroom ${fmt.euro(r.nieuw - r.gasNieuw)})`],
        ['Gas', `${fmt.m3Heel(r.m3Nu)} → ${fmt.m3Heel(r.m3Nieuw)} m³`], ['Extra stroom', `${fmt.m3Heel(r.extraKwh)} kWh (${fmt.euro(r.extraStroom)})`],
        ['Verschil', `${r.verschil >= 0 ? '−' : '+'}${fmt.euro(Math.abs(r.verschil))}`]]);
    })
    .on('mouseleave', () => { markering.style('opacity', 0); verbergTip(); });
}

/** Cumulatief saldo na de investering per jaar; de lijn kruist de nul bij de terugverdientijd. */
export function terugverdienGrafiek(container, punten, terugverdientijd) {
  const root = d3.select(container);
  root.selectAll('*').remove();
  if (!punten.length) { leeg(container, 'Geen gegevens.'); return; }
  const { breedte } = maat(container);
  const h = 220;
  const m = { l: 64, r: 16, t: 16, b: 32 };
  const svg = root.append('svg').attr('viewBox', `0 0 ${breedte} ${h}`).attr('width', '100%')
    .attr('role', 'img').attr('aria-label', 'Saldo van de investering per jaar');
  const x = d3.scaleLinear().domain([0, punten[punten.length - 1].jaar]).range([m.l, breedte - m.r]);
  const ext = d3.extent(punten, (p) => p.saldo);
  const y = d3.scaleLinear().domain([Math.min(0, ext[0]), Math.max(0, ext[1])]).nice().range([h - m.b, m.t]);
  svg.append('g').attr('class', 'as as-y').attr('transform', `translate(${m.l},0)`)
    .call(d3.axisLeft(y).ticks(5).tickSize(-(breedte - m.l - m.r)).tickFormat((v) => nl.format('$,.0f')(v)))
    .call((g) => g.select('.domain').remove());
  svg.append('text').attr('class', 'as-titel').attr('x', m.l).attr('y', m.t - 5).text('€ saldo');
  svg.append('g').attr('class', 'as as-x').attr('transform', `translate(0,${h - m.b})`)
    .call(d3.axisBottom(x).ticks(Math.min(punten.length - 1, Math.floor(breedte / 60))).tickFormat((v) => `${v} j`).tickSizeOuter(0))
    .call((g) => g.select('.domain').remove());
  svg.append('line').attr('class', 'nul-lijn').attr('x1', m.l).attr('x2', breedte - m.r).attr('y1', y(0)).attr('y2', y(0));
  svg.append('path').datum(punten).attr('class', 'lijn sim-lijn').attr('d', d3.line().x((p) => x(p.jaar)).y((p) => y(p.saldo)));
  if (terugverdientijd !== null && terugverdientijd <= punten[punten.length - 1].jaar) {
    svg.append('circle').attr('class', 'sim-punt').attr('r', 5).attr('cx', x(terugverdientijd)).attr('cy', y(0));
    svg.append('text').attr('class', 'lijn-label').attr('x', x(terugverdientijd)).attr('y', y(0) - 10)
      .attr('text-anchor', terugverdientijd > punten[punten.length - 1].jaar * 0.8 ? 'end' : 'middle')
      .text(`terugverdiend na ${nl.format('.1f')(terugverdientijd)} jaar`);
  }
  const lijn = svg.append('line').attr('class', 'hover-lijn').attr('y1', m.t).attr('y2', h - m.b).style('opacity', 0);
  const stap = x(1) - x(0);
  svg.append('g').selectAll('rect').data(punten).join('rect').attr('class', 'raak')
    .attr('x', (p) => x(p.jaar) - stap / 2).attr('width', stap).attr('y', m.t).attr('height', h - m.t - m.b)
    .on('mousemove', (event, p) => {
      lijn.attr('x1', x(p.jaar)).attr('x2', x(p.jaar)).style('opacity', 1);
      toonTip(event, [[p.jaar === 0 ? 'Bij aanschaf' : `Na ${p.jaar} jaar`], [p.saldo >= 0 ? 'Verdiend' : 'Nog terug te verdienen', fmt.euro(Math.abs(p.saldo))]]);
    })
    .on('mouseleave', () => { lijn.style('opacity', 0); verbergTip(); });
}

// ---------- fix-18: Zonnepanelen ----------
/**
 * Gestapelde staven: onder "van het net", midden "direct zelf gebruikt", boven "teruggeleverd".
 * De onderste twee samen zijn het verbruik, de bovenste twee samen de opwek.
 * soort: 'uur' (x = klokuur 0-23) of 'maand' (x = maandsleutel).
 */
export function zonStaven(container, rijen, soort, { max = null } = {}) { // max: vaste schaal, zodat seizoenen te vergelijken zijn
  const root = d3.select(container);
  root.selectAll('*').remove();
  if (!rijen.length) { leeg(container, 'Geen gegevens voor deze selectie.'); return; }
  const { breedte } = maat(container);
  const h = soort === 'uur' ? 260 : 280;
  const m = { l: 56, r: 12, t: 16, b: 28 };
  const svg = root.append('svg').attr('viewBox', `0 0 ${breedte} ${h}`).attr('width', '100%')
    .attr('role', 'img').attr('aria-label', soort === 'uur' ? 'Verbruik en opwek per uur op een gemiddelde dag' : 'Verbruik en opwek per maand');
  // fix-22: met batterij ook 'uit de batterij' (bij verbruik) en 'in de batterij' (bij opwek)
  const velden = [['net', 'zon-net'], ['uit', 'zon-uit'], ['eigen', 'zon-eigen'], ['laad', 'zon-laad'], ['terug', 'zon-terug']];
  const metBat = rijen.some((r) => (r.uit ?? 0) > 0 || (r.laad ?? 0) > 0);
  const reeks = d3.stack().keys(velden.map((v) => v[0])).value((r, k) => r[k] ?? 0)(rijen);
  const x = d3.scaleBand().domain(rijen.map((r) => r.sleutel)).range([m.l, breedte - m.r]).paddingInner(soort === 'uur' ? 0.15 : 0.25);
  const hoog = Math.max(max ?? 0, d3.max(rijen, (r) => r.net + r.eigen + r.terug + (r.uit ?? 0) + (r.laad ?? 0)));
  const y = d3.scaleLinear().domain([0, hoog || 1]).nice().range([h - m.b, m.t]);
  const getal = soort === 'uur' ? nl.format(',.1f') : nl.format(',.0f');
  svg.append('g').attr('class', 'as as-y').attr('transform', `translate(${m.l},0)`)
    .call(d3.axisLeft(y).ticks(5).tickSize(-(breedte - m.l - m.r)).tickFormat(getal))
    .call((g) => g.select('.domain').remove());
  svg.append('text').attr('class', 'as-titel').attr('x', m.l).attr('y', m.t - 5).text(soort === 'uur' ? 'kWh per uur' : 'kWh per maand');
  const klasse = Object.fromEntries(velden);
  svg.append('g').selectAll('g').data(reeks).join('g').attr('class', (s) => klasse[s.key])
    .selectAll('rect').data((s) => s.filter((p) => y(p[0]) - y(p[1]) > 0.5)).join('rect')
    .attr('class', 'segment')
    .attr('x', (p) => x(p.data.sleutel)).attr('width', x.bandwidth())
    .attr('y', (p) => y(p[1])).attr('height', (p) => y(p[0]) - y(p[1]));
  let tickWaarden; let kortLabel;
  if (soort === 'uur') { tickWaarden = rijen.filter((r) => r.uur % 3 === 0).map((r) => r.sleutel); kortLabel = (u) => `${u}:00`; }
  else ({ tickWaarden, kortLabel } = tijdAs(rijen, 'maand', breedte));
  svg.append('g').attr('class', 'as as-x').attr('transform', `translate(0,${h - m.b})`)
    .call(d3.axisBottom(x).tickValues(tickWaarden).tickFormat(kortLabel).tickSizeOuter(0))
    .call((g) => g.select('.domain').remove());
  const markering = svg.append('rect').attr('class', 'hover-kolom').attr('y', m.t)
    .attr('height', h - m.t - m.b).attr('width', x.bandwidth()).style('opacity', 0);
  const kwh = (v) => `${(soort === 'uur' ? nl.format(',.2f') : nl.format(',.0f'))(v)} kWh`;
  svg.append('g').selectAll('rect').data(rijen).join('rect').attr('class', 'raak')
    .attr('x', (r) => x(r.sleutel) - x.step() * x.paddingInner() / 2).attr('width', x.step())
    .attr('y', m.t).attr('height', h - m.t - m.b)
    .on('mousemove', (event, r) => {
      markering.attr('x', x(r.sleutel)).style('opacity', 1);
      const kop = soort === 'uur' ? `${r.uur}:00 tot ${r.uur + 1}:00` : periodeLabel(r.sleutel, 'maand');
      const regels = [[kop], ['Verbruik', kwh(r.eigen + r.net + (r.uit ?? 0))], ['Opwek', kwh(r.eigen + r.terug + (r.laad ?? 0))],
        ['Direct zelf gebruikt', kwh(r.eigen)]];
      if (metBat) regels.push(['Uit de batterij', kwh(r.uit ?? 0)], ['In de batterij', kwh(r.laad ?? 0)]); // fix-22
      regels.push(['Van het net', kwh(r.net)], ['Teruggeleverd', kwh(r.terug)]);
      if (soort === 'maand' && r.volledig === false) regels.push(['Dagen met data', String(r.dagen)]);
      toonTip(event, regels);
    })
    .on('mouseleave', () => { markering.style('opacity', 0); verbergTip(); });
}

// ---------- fix-39: gedeeld door de grafieken van het overzicht ----------
const bekend = (v) => v !== null && v !== undefined;
const perVan = (soort) => (soort === 'jaar' || soort === 'alles' ? 'maand' : 'dag');

/** Plaats van de staven: met een vorig jaar links dat jaar (grijs) en rechts dit jaar, anders de volle breedte. */
function verdeling(x, rijen) {
  const b = x.bandwidth();
  const paar = rijen.some((r) => bekend(r.vorig?.plus));
  return { breedte: paar ? b / 2 : b, nu: (r) => x(r.sleutel) + (paar ? b / 2 : 0), toen: (r) => x(r.sleutel) };
}
function vorigeStaven(svg, rijen, v, y) {
  svg.append('g').selectAll('rect').data(rijen.filter((r) => r.vorig?.plus > 0)).join('rect').attr('class', 'vorig-jaar')
    .attr('x', v.toen).attr('width', v.breedte).attr('y', (r) => y(r.vorig.plus)).attr('height', (r) => Math.max(0, y(0) - y(r.vorig.plus)));
}
/** X-as van het overzicht: dagen (week, maand), maanden (jaar) of jaartallen (alles). */
function overzichtAs(svg, x, rijen, soort, breedte, hoogte) {
  const dagVan = (s) => new Date(`${s}T12:00:00Z`);
  const asLabel = (s) => {
    if (soort === 'alles') return s.slice(0, 4);
    if (soort === 'jaar') return breedte < 480 ? MAANDEN_KORT[Number(s.slice(5)) - 1][0] : MAANDEN_KORT[Number(s.slice(5)) - 1];
    if (soort === 'week') return `${dagVan(s).toLocaleDateString('nl-NL', { weekday: 'short', timeZone: 'UTC' })} ${Number(s.slice(8))}`;
    return String(Number(s.slice(8)));
  };
  const stap = soort === 'maand' ? Math.max(1, Math.ceil(22 / x.step())) : 1;
  const labels = rijen.filter((r, i) => (soort === 'alles' ? r.sleutel.endsWith('-01') : i % stap === 0)).map((r) => r.sleutel);
  svg.append('g').attr('class', 'as as-x').attr('transform', `translate(0,${hoogte})`)
    .call(d3.axisBottom(x).tickValues(labels).tickFormat(asLabel).tickSizeOuter(0))
    .call((g) => g.select('.domain').remove());
}

/**
 * fix-20: verbruik per uur van één dag (P1-meter). rijen: [{uur, sleutel, plus, min}] waarbij plus = afname
 * en min = teruglevering (of null). Uren zonder meting blijven leeg. klasse: CSS-klasse van de afnamestaven.
 */
export function uurStaven(container, rijen, { eenheid, klasse, label, titel, minLabel = 'Teruggeleverd' }) {
  const root = d3.select(container);
  root.selectAll('*').remove();
  if (!rijen.some((r) => r.plus !== null || bekend(r.vorig?.plus))) { leeg(container, 'Geen metingen voor deze dag.'); return; }
  const { breedte } = maat(container);
  const h = 220;
  const m = { l: 52, r: 12, t: 16, b: 28 };
  const heeftMin = rijen.some((r) => (r.min ?? 0) > 0);
  const svg = root.append('svg').attr('viewBox', `0 0 ${breedte} ${h}`).attr('width', '100%')
    .attr('role', 'img').attr('aria-label', `${label} per uur`);
  const x = d3.scaleBand().domain(rijen.map((r) => r.sleutel)).range([m.l, breedte - m.r]).paddingInner(0.15);
  const v = verdeling(x, rijen);
  const hoog = d3.max(rijen, (r) => Math.max(r.plus ?? 0, r.vorig?.plus ?? 0)) || 0;
  const laag = heeftMin ? -(d3.max(rijen, (r) => r.min ?? 0) || 0) : 0;
  const y = d3.scaleLinear().domain([laag, hoog || 0.1]).nice().range([h - m.b, m.t]);
  const getal = nl.format(',.2f');
  svg.append('g').attr('class', 'as as-y').attr('transform', `translate(${m.l},0)`)
    .call(d3.axisLeft(y).ticks(5).tickSize(-(breedte - m.l - m.r)).tickFormat(nl.format(hoog < 1 ? ',.2f' : ',.1f'))) // fix-32: kleine waarden met 2 decimalen
    .call((g) => g.select('.domain').remove());
  svg.append('text').attr('class', 'as-titel').attr('x', m.l).attr('y', m.t - 5).text(heeftMin ? `${titel} (${eenheid} per uur), onder nul: teruggeleverd` : `${titel} (${eenheid} per uur)`);
  const nul = y(0);
  vorigeStaven(svg, rijen, v, y);
  svg.append('g').selectAll('rect').data(rijen.filter((r) => r.plus > 0)).join('rect').attr('class', (r) => (r.lopend ? `${klasse} lopend` : klasse))
    .attr('x', v.nu).attr('width', v.breedte)
    .attr('y', (r) => y(r.plus)).attr('height', (r) => Math.max(0, nul - y(r.plus)));
  if (heeftMin) {
    svg.append('g').selectAll('rect').data(rijen.filter((r) => r.min > 0)).join('rect').attr('class', (r) => (r.lopend ? 'zon-eigen lopend' : 'zon-eigen'))
      .attr('x', v.nu).attr('width', v.breedte)
      .attr('y', nul).attr('height', (r) => Math.max(0, y(-r.min) - nul));
  }
  svg.append('g').attr('class', 'as as-x').attr('transform', `translate(0,${h - m.b})`)
    .call(d3.axisBottom(x).tickValues(rijen.filter((r) => r.uur % 3 === 0).map((r) => r.sleutel)).tickFormat((u) => `${u}:00`).tickSizeOuter(0))
    .call((g) => g.select('.domain').remove());
  const markering = svg.append('rect').attr('class', 'hover-kolom').attr('y', m.t)
    .attr('height', h - m.t - m.b).attr('width', x.bandwidth()).style('opacity', 0);
  svg.append('g').selectAll('rect').data(rijen).join('rect').attr('class', 'raak')
    .attr('x', (r) => x(r.sleutel) - x.step() * x.paddingInner() / 2).attr('width', x.step())
    .attr('y', m.t).attr('height', h - m.t - m.b)
    .on('mousemove', (event, r) => {
      markering.attr('x', x(r.sleutel)).style('opacity', 1);
      const regels = [[`${r.uur}:00 tot ${r.uur + 1}:00`], [label, r.plus === null ? 'geen meting' : `${getal(r.plus)} ${eenheid}`]];
      if (bekend(r.vorig?.plus)) regels.push([r.vorig.label, `${getal(r.vorig.plus)} ${eenheid}`]); // fix-39
      if (heeftMin && r.min !== null) regels.push([minLabel, `${getal(r.min)} ${eenheid}`]);
      if (r.lopend) regels.push([r.lopend]); // fix-32
      toonTip(event, regels);
    })
    .on('mouseleave', () => { markering.style('opacity', 0); verbergTip(); });
}

/**
 * fix-29: stroomprijs per uur. rijen: [{ sleutel, uur, dagLabel, waarde, nu }]; waarde in €/kWh.
 * Het huidige uur krijgt een eigen kleur; bij een dagwissel staat de dag onder de as.
 */
export function stroomUurStaven(container, rijen, { label, tipRegels }) {
  const root = d3.select(container);
  root.selectAll('*').remove();
  if (!rijen.length) { leeg(container, 'Geen stroomprijzen beschikbaar.'); return; }
  const { breedte } = maat(container);
  const h = 210;
  const m = { l: 52, r: 12, t: 16, b: 40 };
  const svg = root.append('svg').attr('viewBox', `0 0 ${breedte} ${h}`).attr('width', '100%')
    .attr('role', 'img').attr('aria-label', label);
  const x = d3.scaleBand().domain(rijen.map((r) => r.sleutel)).range([m.l, breedte - m.r]).paddingInner(0.15);
  const laag = Math.min(0, d3.min(rijen, (r) => r.waarde));
  const hoog = Math.max(0.05, d3.max(rijen, (r) => r.waarde));
  const y = d3.scaleLinear().domain([laag, hoog]).nice().range([h - m.b, m.t]);
  const euro = nl.format(',.2f');
  svg.append('g').attr('class', 'as as-y').attr('transform', `translate(${m.l},0)`)
    .call(d3.axisLeft(y).ticks(5).tickSize(-(breedte - m.l - m.r)).tickFormat((v) => `€ ${euro(v)}`))
    .call((g) => g.select('.domain').remove());
  svg.append('text').attr('class', 'as-titel').attr('x', m.l).attr('y', m.t - 5).text('€ per kWh, per uur');
  const nul = y(0);
  svg.append('g').selectAll('rect').data(rijen).join('rect')
    .attr('class', (r) => (r.nu ? 'stroom-nu' : (r.waarde < 0 ? 'stroom-neg' : 'stroom-staaf')))
    .attr('x', (r) => x(r.sleutel)).attr('width', x.bandwidth())
    .attr('y', (r) => (r.waarde >= 0 ? y(r.waarde) : nul))
    .attr('height', (r) => Math.max(1, Math.abs(y(r.waarde) - nul)));
  svg.append('g').attr('class', 'as as-x').attr('transform', `translate(0,${h - m.b})`)
    .call(d3.axisBottom(x).tickValues(rijen.filter((r) => r.uur % (x.step() < 12 ? 6 : 3) === 0).map((r) => r.sleutel))
      .tickFormat((k) => `${rijen.find((r) => r.sleutel === k).uur}:00`).tickSizeOuter(0))
    .call((g) => g.select('.domain').remove());
  // dagnaam onder het eerste uur van elke dag, met een scheidingslijn
  for (const r of rijen.filter((q, i) => i === 0 || q.dagLabel !== rijen[i - 1].dagLabel)) {
    const xs = x(r.sleutel) - (x.step() * x.paddingInner()) / 2;
    if (r !== rijen[0]) svg.append('line').attr('class', 'dag-scheiding').attr('x1', xs).attr('x2', xs).attr('y1', m.t).attr('y2', h - m.b + 30);
    svg.append('text').attr('class', 'as-titel').attr('x', xs + 4).attr('y', h - 6).text(r.dagLabel);
  }
  const markering = svg.append('rect').attr('class', 'hover-kolom').attr('y', m.t)
    .attr('height', h - m.t - m.b).attr('width', x.bandwidth()).style('opacity', 0);
  svg.append('g').selectAll('rect').data(rijen).join('rect').attr('class', 'raak')
    .attr('x', (r) => x(r.sleutel) - (x.step() * x.paddingInner()) / 2).attr('width', x.step())
    .attr('y', m.t).attr('height', h - m.t - m.b)
    .on('mousemove', (event, r) => { markering.attr('x', x(r.sleutel)).style('opacity', 1); toonTip(event, tipRegels(r)); })
    .on('mouseleave', () => { markering.style('opacity', 0); verbergTip(); });
}

const klok = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

/** fix-35: vermogen door de dag. punten: [{van, tot, afname, terug}] in minuten en watt (zie vermogenVanDag). */
export function vermogenLijn(container, punten) {
  const root = d3.select(container);
  root.selectAll('*').remove();
  if (!punten.some((p) => p.afname !== null)) { leeg(container, 'Geen metingen voor deze dag.'); return; }
  const { breedte } = maat(container);
  const h = 260;
  const m = { l: 52, r: 12, t: 18, b: 28 };
  const heeftTerug = punten.some((p) => (p.terug ?? 0) > 0);
  const x = d3.scaleLinear().domain([0, 1440]).range([m.l, breedte - m.r]);
  const y = d3.scaleLinear().domain([heeftTerug ? -d3.max(punten, (p) => p.terug ?? 0) : 0, Math.max(100, d3.max(punten, (p) => p.afname ?? 0))])
    .nice().range([h - m.b, m.t]);
  const svg = root.append('svg').attr('viewBox', `0 0 ${breedte} ${h}`).attr('width', '100%')
    .attr('role', 'img').attr('aria-label', 'Gemiddeld vermogen per kwartier');
  svg.append('g').attr('class', 'as as-y').attr('transform', `translate(${m.l},0)`)
    .call(d3.axisLeft(y).ticks(5).tickSize(-(breedte - m.l - m.r)).tickFormat(nl.format(',.0f')))
    .call((g) => g.select('.domain').remove());
  svg.append('text').attr('class', 'as-titel').attr('x', m.l).attr('y', m.t - 7)
    .text(heeftTerug ? 'Vermogen (watt), onder nul: teruggeleverd' : 'Vermogen (watt), gemiddeld per kwartier');
  // Traplijn: elk kwartier is een gemiddelde, dus geen schuine lijn tussen de punten. Een gat breekt de lijn.
  const trap = (k, teken) => punten.flatMap((p, i) => {
    const gat = i > 0 && punten[i - 1].tot !== p.van ? [{ x: p.van, y: null }] : [];
    const w = p[k] === null ? null : teken * p[k];
    return [...gat, { x: p.van, y: w }, { x: p.tot, y: w }];
  });
  const vlak = d3.area().defined((d) => d.y !== null).x((d) => x(d.x)).y0(y(0)).y1((d) => y(d.y));
  const lijn = d3.line().defined((d) => d.y !== null).x((d) => x(d.x)).y((d) => y(d.y));
  for (const [k, teken, naam] of heeftTerug ? [['afname', 1, 'afname'], ['terug', -1, 'terug']] : [['afname', 1, 'afname']]) {
    const reeks = trap(k, teken);
    svg.append('path').datum(reeks).attr('class', `p1-vlak ${naam}`).attr('d', vlak);
    svg.append('path').datum(reeks).attr('class', `lijn p1-lijn ${naam}`).attr('d', lijn);
  }
  svg.append('g').attr('class', 'as as-x').attr('transform', `translate(0,${h - m.b})`)
    .call(d3.axisBottom(x).tickValues(d3.range(0, 1441, breedte < 480 ? 360 : 180)).tickFormat(klok).tickSizeOuter(0));
  const wijzer = svg.append('line').attr('class', 'hover-lijn').attr('y1', m.t).attr('y2', h - m.b).style('opacity', 0);
  svg.append('rect').attr('class', 'raak').attr('x', m.l).attr('y', m.t).attr('width', breedte - m.l - m.r).attr('height', h - m.t - m.b)
    .on('mousemove', (event) => {
      const min = x.invert(d3.pointer(event)[0]);
      const p = punten.find((q) => min >= q.van && min < q.tot);
      if (!p) { wijzer.style('opacity', 0); verbergTip(); return; }
      const midden = x((p.van + p.tot) / 2);
      wijzer.attr('x1', midden).attr('x2', midden).style('opacity', 1);
      const w = (v) => (v === null ? 'geen meting' : `${nl.format(',.0f')(v)} W`);
      const regels = [[`${klok(p.van)} tot ${klok(p.tot)}`], ['Van het net', w(p.afname)]];
      if (heeftTerug) regels.push(['Teruggeleverd', w(p.terug)]);
      toonTip(event, regels);
    })
    .on('mouseleave', () => { wijzer.style('opacity', 0); verbergTip(); });
}

/** fix-35: staven per dag (week, maand) of per maand (jaar). rijen: [{sleutel, plus, min, lopend}]. */
export function overzichtStaven(container, rijen, { soort, eenheid, klasse, label, titel }) {
  const root = d3.select(container);
  root.selectAll('*').remove();
  if (!rijen.some((r) => r.plus !== null || bekend(r.vorig?.plus))) { leeg(container, `Geen metingen voor ${titel.toLowerCase()} in deze periode.`); return; }
  const { breedte } = maat(container);
  const h = 230;
  const m = { l: 52, r: 12, t: 18, b: 28 };
  const heeftMin = rijen.some((r) => (r.min ?? 0) > 0);
  const x = d3.scaleBand().domain(rijen.map((r) => r.sleutel)).range([m.l, breedte - m.r]).paddingInner(0.2);
  const v = verdeling(x, rijen);
  const hoog = d3.max(rijen, (r) => Math.max(r.plus ?? 0, r.vorig?.plus ?? 0)) || 0.1;
  const y = d3.scaleLinear().domain([heeftMin ? -d3.max(rijen, (r) => r.min ?? 0) : 0, hoog]).nice().range([h - m.b, m.t]);
  const per = perVan(soort);
  const svg = root.append('svg').attr('viewBox', `0 0 ${breedte} ${h}`).attr('width', '100%')
    .attr('role', 'img').attr('aria-label', `${label} per ${per}`);
  svg.append('g').attr('class', 'as as-y').attr('transform', `translate(${m.l},0)`)
    .call(d3.axisLeft(y).ticks(5).tickSize(-(breedte - m.l - m.r)).tickFormat(nl.format(hoog < 5 ? ',.1f' : ',.0f')))
    .call((g) => g.select('.domain').remove());
  svg.append('text').attr('class', 'as-titel').attr('x', m.l).attr('y', m.t - 7)
    .text(heeftMin ? `${titel} (${eenheid} per ${per}), onder nul: teruggeleverd` : `${titel} (${eenheid} per ${per})`);
  const nul = y(0);
  vorigeStaven(svg, rijen, v, y);
  const staaf = (reeks, kl, boven) => svg.append('g').selectAll('rect').data(reeks).join('rect')
    .attr('class', (r) => (r.lopend ? `${kl} lopend` : kl)).attr('x', v.nu).attr('width', v.breedte)
    .attr('y', (r) => (boven ? y(r.plus) : nul)).attr('height', (r) => Math.max(0, boven ? nul - y(r.plus) : y(-r.min) - nul));
  staaf(rijen.filter((r) => r.plus > 0), klasse, true);
  if (heeftMin) staaf(rijen.filter((r) => r.min > 0), 'zon-eigen', false);
  overzichtAs(svg, x, rijen, soort, breedte, h - m.b);
  const markering = svg.append('rect').attr('class', 'hover-kolom').attr('y', m.t)
    .attr('height', h - m.t - m.b).attr('width', x.bandwidth()).style('opacity', 0);
  const getal = (v) => (v === null ? 'geen meting' : `${nl.format(',.2f')(v)} ${eenheid}`);
  svg.append('g').selectAll('rect').data(rijen).join('rect').attr('class', 'raak')
    .attr('x', (r) => x(r.sleutel) - (x.step() * x.paddingInner()) / 2).attr('width', x.step())
    .attr('y', m.t).attr('height', h - m.t - m.b)
    .on('mousemove', (event, r) => {
      markering.attr('x', x(r.sleutel)).style('opacity', 1);
      const regels = [[periodeLabel(r.sleutel, per)], [label, getal(r.plus)]];
      if (bekend(r.vorig?.plus)) regels.push([periodeLabel(r.vorig.sleutel, per), getal(r.vorig.plus)]); // fix-39
      if (heeftMin) regels.push(['Teruggeleverd', getal(r.min)]);
      if (r.lopend) regels.push([`${per} loopt nog`]);
      toonTip(event, regels);
    })
    .on('mouseleave', () => { markering.style('opacity', 0); verbergTip(); });
}

/**
 * fix-39: gemiddelde buitentemperatuur van deze periode (lijn) en een jaar eerder (streeplijn).
 * rijen: [{sleutel, temp, temp_min, temp_max, vorig: {sleutel, temp} | null}]. Zelfde as als overzichtStaven.
 */
export function tempLijnen(container, rijen, soort) {
  const root = d3.select(container);
  root.selectAll('*').remove();
  const waarden = rijen.flatMap((r) => [r.temp, r.vorig?.temp]).filter(bekend);
  if (!waarden.length) { leeg(container, 'Geen temperaturen voor deze periode.'); return; }
  const { breedte } = maat(container);
  const h = 170;
  const m = { l: 52, r: 12, t: 18, b: 28 };
  const per = perVan(soort);
  const x = d3.scaleBand().domain(rijen.map((r) => r.sleutel)).range([m.l, breedte - m.r]).paddingInner(0.2);
  const y = d3.scaleLinear().domain([Math.min(0, d3.min(waarden)), Math.max(5, d3.max(waarden))]).nice().range([h - m.b, m.t]);
  const svg = root.append('svg').attr('viewBox', `0 0 ${breedte} ${h}`).attr('width', '100%')
    .attr('role', 'img').attr('aria-label', `Gemiddelde buitentemperatuur per ${per}`);
  svg.append('g').attr('class', 'as as-y').attr('transform', `translate(${m.l},0)`)
    .call(d3.axisLeft(y).ticks(4).tickSize(-(breedte - m.l - m.r)).tickFormat((t) => `${t}°`))
    .call((g) => g.select('.domain').remove());
  svg.append('text').attr('class', 'as-titel').attr('x', m.l).attr('y', m.t - 7).text('Buitentemperatuur (gemiddelde, °C)');
  if (y.domain()[0] < 0) svg.append('line').attr('class', 'nul').attr('x1', m.l).attr('x2', breedte - m.r).attr('y1', y(0)).attr('y2', y(0));
  const midden = (r) => x(r.sleutel) + x.bandwidth() / 2;
  const teken = (waarde, klasse) => {
    svg.append('path').datum(rijen).attr('class', `lijn ${klasse}`)
      .attr('d', d3.line().defined((r) => bekend(waarde(r))).x(midden).y((r) => y(waarde(r))));
    // Een losse dag tussen gaten heeft geen lijnstuk; een stip houdt hem zichtbaar.
    const los = rijen.filter((r, i) => bekend(waarde(r)) && !(i > 0 && bekend(waarde(rijen[i - 1]))) && !(i < rijen.length - 1 && bekend(waarde(rijen[i + 1]))));
    svg.append('g').selectAll('circle').data(los).join('circle').attr('class', `punt-${klasse}`).attr('cx', midden).attr('cy', (r) => y(waarde(r))).attr('r', 3);
  };
  teken((r) => r.vorig?.temp, 'temp-vorig');
  teken((r) => r.temp, 'temp');
  overzichtAs(svg, x, rijen, soort, breedte, h - m.b);
  const markering = svg.append('rect').attr('class', 'hover-kolom').attr('y', m.t)
    .attr('height', h - m.t - m.b).attr('width', x.bandwidth()).style('opacity', 0);
  svg.append('g').selectAll('rect').data(rijen).join('rect').attr('class', 'raak')
    .attr('x', (r) => x(r.sleutel) - (x.step() * x.paddingInner()) / 2).attr('width', x.step())
    .attr('y', m.t).attr('height', h - m.t - m.b)
    .on('mousemove', (event, r) => {
      markering.attr('x', x(r.sleutel)).style('opacity', 1);
      const regels = [[periodeLabel(r.sleutel, per)], ['Gemiddeld', bekend(r.temp) ? fmt.temp(r.temp) : 'nog niet bekend']];
      if (bekend(r.temp_min) && bekend(r.temp_max)) regels.push(['Nacht – dag', `${fmt.temp(r.temp_min)} – ${fmt.temp(r.temp_max)}`]);
      if (bekend(r.vorig?.temp)) regels.push([periodeLabel(r.vorig.sleutel, per), fmt.temp(r.vorig.temp)]);
      toonTip(event, regels);
    })
    .on('mouseleave', () => { markering.style('opacity', 0); verbergTip(); });
}

/** fix-41: kosten per maand; rijen: [{sleutel, contract (of null), dynamisch, kwh, dagen}]. */
export function contractStaven(container, rijen) {
  const root = d3.select(container);
  root.selectAll('*').remove();
  if (!rijen.length) { leeg(container, 'Geen dagen met verbruik en marktprijs in deze periode.'); return; }
  const { breedte } = maat(container);
  const h = 230;
  const m = { l: 52, r: 12, t: 18, b: 28 };
  const paren = rijen.map((r) => ({ ...r, plus: r.dynamisch, vorig: { plus: r.contract } }));
  const x = d3.scaleBand().domain(rijen.map((r) => r.sleutel)).range([m.l, breedte - m.r]).paddingInner(0.2);
  const v = verdeling(x, paren);
  const waarden = paren.flatMap((r) => [r.plus, r.vorig.plus ?? 0]);
  const y = d3.scaleLinear().domain([Math.min(0, d3.min(waarden)), d3.max(waarden) || 1]).nice().range([h - m.b, m.t]);
  const svg = root.append('svg').attr('viewBox', `0 0 ${breedte} ${h}`).attr('width', '100%')
    .attr('role', 'img').attr('aria-label', 'Stroomkosten per maand met je huidige contract en met een dynamisch contract');
  svg.append('g').attr('class', 'as as-y').attr('transform', `translate(${m.l},0)`)
    .call(d3.axisLeft(y).ticks(5).tickSize(-(breedte - m.l - m.r)).tickFormat((w) => nl.format('$,.0f')(w)))
    .call((g) => g.select('.domain').remove());
  svg.append('text').attr('class', 'as-titel').attr('x', m.l).attr('y', m.t - 7).text('Stroomkosten (€ per maand)');
  vorigeStaven(svg, paren, v, y);
  svg.append('g').selectAll('rect').data(paren).join('rect').attr('class', 'sim-stroom').attr('x', v.nu).attr('width', v.breedte)
    .attr('y', (r) => Math.min(y(0), y(r.plus))).attr('height', (r) => Math.abs(y(0) - y(r.plus)));
  const { tickWaarden, kortLabel } = tijdAs(rijen, 'maand', breedte);
  svg.append('g').attr('class', 'as as-x').attr('transform', `translate(0,${h - m.b})`)
    .call(d3.axisBottom(x).tickValues(tickWaarden).tickFormat(kortLabel).tickSizeOuter(0))
    .call((g) => g.select('.domain').remove());
  const markering = svg.append('rect').attr('class', 'hover-kolom').attr('y', m.t)
    .attr('height', h - m.t - m.b).attr('width', x.bandwidth()).style('opacity', 0);
  svg.append('g').selectAll('rect').data(rijen).join('rect').attr('class', 'raak')
    .attr('x', (r) => x(r.sleutel) - (x.step() * x.paddingInner()) / 2).attr('width', x.step())
    .attr('y', m.t).attr('height', h - m.t - m.b)
    .on('mousemove', (event, r) => {
      markering.attr('x', x(r.sleutel)).style('opacity', 1);
      const regels = [[periodeLabel(r.sleutel, 'maand')], ['Dynamisch', fmt.euro(r.dynamisch)]];
      if (r.contract !== null) regels.push(['Jouw tarief', fmt.euro(r.contract)]);
      regels.push(['Verbruik', `${nl.format(',.0f')(r.kwh)} kWh in ${r.dagen} ${r.dagen === 1 ? 'dag' : 'dagen'}`]);
      toonTip(event, regels);
    })
    .on('mouseleave', () => { markering.style('opacity', 0); verbergTip(); });
}
