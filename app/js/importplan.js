// fix-36: rekent uit wat een import met de bestaande gegevens doet, vóórdat er iets wordt opgeslagen.
// De app toont dit plan en slaat pas op na een tik op de bevestigingsknop. Dit bestand rekent alleen.

import { controleer, snoei, vandaagNL } from './drager.js';
import { voegSamen } from './import.js';

export const isVoorbeeld = (bron) => /^Voorbeelddata/.test(bron || '');

function deelplan(drager, bestaand, lagen, vervang, vandaag) {
  if (!lagen.some((l) => l.dagen.length)) return null;
  const oud = bestaand.rijen;
  // Voorbeelddata nooit mengen met echte data.
  const voorbeeldWeg = oud.length > 0 && isVoorbeeld(bestaand.bron);
  const vervangt = vervang || voorbeeldWeg;
  let rijen = vervangt ? [] : oud;
  const plan = { nieuw: 0, bijgewerkt: 0, behouden: 0, overgeslagen: 0 };
  for (const l of lagen) {
    const s = voegSamen(rijen, l.dagen, { alleenAanvullen: l.alleenAanvullen });
    rijen = s.dagen;
    plan.nieuw += s.toegevoegd;
    plan.bijgewerkt += s.vervangen;
    if (l.alleenAanvullen) plan.overgeslagen += s.behouden; else plan.behouden += s.behouden;
  }
  const s = snoei(drager, controleer(drager, rijen), vandaag);
  const over = new Set(s.rijen.map((r) => r.datum));
  return {
    ...plan,
    rijen: s.rijen,
    toekomst: s.toekomst,
    leegVooraf: s.leegVooraf,
    vervangt,
    voorbeeldWeg,
    bestaand: oud.length,
    // Dagen die er nu zijn en na de import niet meer (voorbeelddata telt niet als verlies).
    verdwijnt: voorbeeldWeg ? 0 : oud.filter((r) => !over.has(r.datum)).length,
  };
}

/**
 * bestaand: { gas: {rijen, bron}, stroom: {rijen, bron} }
 * gelezen:  { gas: [...], gasAanvullen: [...], stroom: [...] }   (gasAanvullen = uit meterstanden)
 * Geeft { gas, stroom }; null voor een drager die niet in de bestanden zit.
 */
export function maakImportPlan(bestaand, gelezen, vervang = false, vandaag = vandaagNL()) {
  return {
    gas: deelplan('gas', bestaand.gas, [{ dagen: gelezen.gas }, { dagen: gelezen.gasAanvullen, alleenAanvullen: true }], vervang, vandaag),
    stroom: deelplan('stroom', bestaand.stroom, [{ dagen: gelezen.stroom }], vervang, vandaag),
  };
}
