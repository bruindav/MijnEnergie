<!-- fix-1, bijgewerkt in fix-5, fix-6, fix-9, fix-12, fix-13, fix-14, fix-15, fix-17, fix-18, fix-21, fix-22, fix-23, fix-24, fix-25, fix-26, fix-27, fix-39, fix-40 en fix-41 -->
# Rekenregels

Overgenomen uit het eerdere gasdashboard. De app en de scripts volgen deze regels.

## Verbruik
- **Dag/nacht:** dag = 07:00–23:00, nacht = 23:00–07:00 (uur van het tijdstip waarop het uur begint).
- **Graaddagen:** max(0, 18 − daggemiddelde temperatuur). Alleen bij gas. Temperatuur per adres (fix-12): Open-Meteo voor de ingestelde plaats; zonder plaats De Bilt. Een plaats of postcode wordt via de geocoder van Open-Meteo omgezet naar coördinaten (afgerond op ongeveer 1 km). Bron temperatuur: KNMI, station 260 (De Bilt), TG/TN/TX in tienden °C.
- **m³ per graaddag:** verbruik ÷ graaddagen. Dit is het verbruik gecorrigeerd voor het weer. De app laat het weg als een periode minder dan 5 graaddagen heeft.
- **Weggelaten dagen (fix-13):** dagen na vandaag en lege dagen (geen verbruik en geen kosten) vóór het eerste verbruik tellen niet mee. Sommige exports lopen door tot het eind van het jaar; die dagen zouden een jaar anders "volledig" maken.
- **Volledig jaar:** 1 januari en 31 december zijn aanwezig en er ontbreken hooguit 10 dagen.
- **Overzicht (fix-39):** zie onderaan.
- **Maandvergelijking:** maanden met minder dan 25 meetdagen tellen niet mee in de grafiek "zelfde maand, verschillende jaren".

## Meterstanden (fix-6)
- Een stand op datum D geldt als begin van die dag: verbruik(D) = stand(D+1) − stand(D), per register (stroom: normaal, dal, teruglevering normaal, teruglevering dal; gas: m³).
- Regels met alleen nullen tellen niet als stand.
- Meerdere standen op één datum: de laagste die niet lager is dan de vorige stand.
- **Meterwissel** (een register daalt): verbruik = rest op de oude meter + de nieuwe stand (nieuwe meter begint bij 0); geschat.
- Gat van meerdere dagen met verbruik: gelijk verdeeld over die dagen (geschat). Gat van meer dan 3 dagen zonder enige toename: die dagen blijven leeg.
- Meterstanden van gas vullen alleen dagen aan waarvoor nog geen (uur)data is; uurdata gaat voor.
- Stroomdagen krijgen de temperatuur van dezelfde gasdag, anders via Open-Meteo.

## Kosten en prijzen (fix-2)
- **€ (kosten):** alleen de variabele marktprijs per uur × verbruik, incl. btw, zonder opslag, energiebelasting en vaste kosten.
- **Kale marktprijs:** kosten ÷ m³ (dus gewogen naar de uren waarin je stookte).
- **Jouw prijs (dynamisch):** kale marktprijs + opslag (standaard €0,13/m³ incl. btw), en bij "Totaalprijs" plus de energiebelasting van dat jaar.
- **Energiebelasting gas incl. btw:** zie `app/data/publiek/energiebelasting_gas.csv` (2022 €0,4902; 2023 €0,5927; 2024 €0,7054; 2025 €0,6995; 2026 €0,7268). Na januari 2027 het tarief van 2027 toevoegen.
- **Vast tarief (CBS):** CBS 85592NED, gemiddeld leveringstarief van vaste én variabele contracten (een aparte reeks voor alleen vast bestaat niet). Ontbreekt een maand, dan geldt de laatst bekende maand.
- **Voordeel:** (vast − jouw prijs) × m³. Positief betekent dat dynamisch goedkoper was.
- **Actuele dagprijs (fix-9):** kale marktprijs per gasdag (06:00–06:00) per m³ excl. btw, gemiddeld over de uren; in de app incl. btw = × 1,21. De publicatie-workflow haalt elke ochtend de laatste 60 dagen op (`scripts/haal_dagprijzen.py`, bron EnergyZero, reserve easyEnergy) en zet ze in `data/dagprijzen.json` naast de app. Lukt dat niet, dan toont de app "niet beschikbaar".
- **Prijzen per periode (fix-9):** alleen dagen met kosten én verbruik. Kale marktprijs = Σ€ ÷ Σm³. Vast tarief (CBS) = verbruiksgewogen gemiddelde van de maandtarieven. Jouw prijs = kale marktprijs + opslag. Bij totaalprijs komt de (verbruiksgewogen) energiebelasting bij beide; het voordeel verandert daardoor niet.
- **Gemiddelde gasprijs bij het overzicht (fix-9):** de info-knop bij "Gaskosten (marktprijs)" toont Σ€ ÷ Σm³ van die periode en wat er wel (btw) en niet (opslag, energiebelasting, netbeheer, vaste kosten) in zit.

## Kosten per maand (fix-14)
Per dag berekend en per maand opgeteld. Alle onderdelen excl. btw; de btw is een apart onderdeel (21%, juli t/m december 2022: 9%).
- **Verbruik gas:** marktprijskosten uit de export ÷ (1 + btw). Dagen zonder marktprijs (meterstanden) krijgen geen leveringskosten, ook niet in de vergelijking.
- **Opslag gas:** m³ × opslag (instelling bij Gasprijs) ÷ (1 + btw).
- **Verbruik stroom:** netto kWh (verbruik − teruglevering, saldering per dag benaderd) × leveringstarief van het adres ÷ (1 + btw).
- **Energiebelasting:** gas uit `energiebelasting_gas.csv`, stroom uit `energiebelasting_stroom.csv` (per kWh, netto).
- **Contracten (fix-15):** per adres een lijst contractperiodes (leverancier, vast of dynamisch, van, tot en met). Elke dag rekent met het contract van die dag. Dynamisch: gas = marktprijs uit de export + opslag per m³; stroom = opgegeven gemiddelde prijs per kWh. Vast: leveringstarief per m³ en per kWh. Bedragen worden ingevoerd zoals op het contract: excl. of incl. btw, vaste kosten per dag, maand of jaar (omgerekend naar dagen in die maand of dat jaar). Staat "incl. energiebelasting" aan ("incl. btw en overheidsheffingen"), dan wordt de energiebelasting van het beginjaar van het contract van de prijs per m³/kWh afgehaald. Periodes mogen niet overlappen; dagen zonder contract krijgen geen leveringskosten.
- **Vaste leveringskosten:** per contract, per maand (incl. btw), naar rato van de dagen met data. Bij bekende leveranciers (`leveranciers.csv`, peildatum in de tabel) wordt een voorstel ingevuld.
- **Netbeheer (fix-15):** per adres een netbeheerder voor stroom en gas, zelf te kiezen (op te zoeken met de postcode op eancodeboek.nl; die dienst staat geen opvragen vanuit een andere website toe). Staan netbeheerkosten in het contract, dan gelden die. Anders: bedrag per maand = jaarbedrag uit `netbeheer.csv` ÷ 12, waarbij een eigen bedrag per jaar voorgaat. Ontbreekt beide, dan het oude bedrag uit fix-14, anders € 0 met een melding.
- **Overgang van fix-14:** zonder contracten worden de oude instellingen één dynamisch contract zonder periode.
- **Vermindering energiebelasting:** per elektriciteitsaansluiting per jaar (tabel), naar rato per dag, alleen bij stroomdata en als het vinkje aan staat. 2022 staat niet in de tabel.
- **Bij vast tarief:** dezelfde opbouw (zelfde vaste leveringskosten en netbeheer), maar levering gas = m³ × vast tarief (CBS-gemiddelde of eigen tarief, zie Gasprijs) en levering stroom = kWh × vast vergelijkingstarief van het adres; geen opslag.
- Tarieven en vaste kosten zijn per adres opgeslagen (in de adreslijst, lokaal of in Firestore).

## Simulatie: hybride warmtepomp (fix-17, offerte toetsen fix-23)
Tabblad Simulatie. Rekent met de gekozen periode (laatste 12 maanden met gasdata of een kalenderjaar) en de contracten van het adres.
- **Warm water en koken (basis):** gemiddeld gasverbruik per dag in instelbare maanden (standaard mei t/m juli; eerst binnen de periode, anders alle jaren), of een eigen waarde in m³ per dag.
- **Gas straks:** per dag stookgas = verbruik − basis (minimaal 0); daarvan besparing% minder m³. Bij dynamisch gas daalt de marktprijskost van die dag naar rato. Energiebelasting en opslag dalen mee; vaste leveringskosten en netbeheer gas blijven (de cv-ketel blijft).
- **Extra stroom:** via SCOP: bespaarde m³ × 9,769 kWh × ketelrendement ÷ SCOP (standaard 90% en 3,5: ongeveer 2,5 kWh per m³). Of via een opgegeven stroomverbruik in kWh per jaar, verdeeld over de dagen naar rato van het bespaarde gas; de app toont de SCOP die daarmee overeenkomt.
- **Aanvoertemperatuur (fix-24, standaard):** SCOP = SCOP35 + (SCOP55 − SCOP35) × (aanvoer − 35) ÷ 20, begrensd op 1..8 (standaard 4,7 bij 35 °C en 3,5 bij 55 °C, aanvoer 39 °C). Oude instellingen met SCOP 3,5 en zonder aanvoertemperatuur gaan hierop over. Offerte toetsen vergelijkt een genoemde SCOP met deze waarde (meer dan 0,5 hoger: optimistisch).
- **COP per dag (fix-25):** bij "Aanvoertemperatuur" rekent de app per dag. Aanvoer: vast, of weersafhankelijk op een rechte stooklijn tussen (−10 °C buiten, aanvoer koud; standaard 55 °C) en (+15 °C buiten, aanvoer warm; standaard 30 °C), daarbuiten vlak. COP = SCOP bij die aanvoer × (Tc − (T_ref − 5)) ÷ (Tc − (Tbuiten − 5)), met Tc = aanvoer + 5 en T_ref = 5 °C (de buitentemperatuur waarbij de COP gelijk is aan de seizoens-SCOP), begrensd op 1..8. Dagen zonder temperatuur rekenen met 5 °C. Extra stroom per dag = bespaarde m³ × 9,769 × ketelrendement ÷ COP. De getoonde SCOP is het gewogen gemiddelde (warmte ÷ stroom).
- **Types vergelijken:** besparing, stroomverbruik, investering, subsidie en onderhoud per type bewaren (maximaal 8, in localStorage); periode, basis, stroomprijs en ketelrendement gelden voor alle types.
- **Prijs extra stroom:** een eigen prijs per kWh (alles incl.), of anders: leveringstarief van het contract van die dag (zonder energiebelasting) + energiebelasting van dat jaar, plus btw. Zonder contract: het vaste vergelijkingstarief uit Kosten. Vaste kosten veranderen niet.
- **Per jaar:** totaal over de periode × 365 ÷ dagen met gasdata.
- **Terugverdientijd:** (investering − subsidie) ÷ (besparing per jaar − extra onderhoud per jaar). Geen terugverdientijd als dat ≤ 0 is.
- Niet meegenomen: prijsstijgingen, het einde van de salderingsregeling (2027), verandering van de ISDE-subsidie. De instellingen staan alleen in de browser (localStorage), zonder verbruiksdata.

### Offerte toetsen (fix-23)
Kaart in de warmtepompsimulatie. Velden: merk/type, vermogen (kW), prijs, ISDE, onderhoud per jaar, gasverbruik volgens de offerte, beloofde m³ minder, beloofde € per jaar, terugverdientijd, en (optioneel) stroomverbruik in kWh per jaar of SCOP. Alleen getallen en merk/type, in localStorage; geen naam of adres.
- **Offerte met jouw prijzen:** besparing% = beloofde m³ ÷ jouw stookgas per jaar (max. 100%), stroom via de genoemde kWh of SCOP (anders de SCOP van de simulatie), prijs/subsidie/onderhoud uit de offerte; verder dezelfde rekenregels als de simulatie.
- **Jouw simulatie:** besparing% en SCOP uit de simulatie, prijs/subsidie/onderhoud uit de offerte.
- **Gas- en stroomprijs uit de offerte (fix-26, optioneel):** offertekolom Minder gaskosten = beloofde m³ × gasprijs offerte; Extra stroomkosten = kWh (genoemd, of m³ × 9,769 × ketelrendement ÷ genoemde SCOP) × stroomprijs offerte. Controles: gasprijs offerte > 110% van jouw prijs per bespaarde m³ (let op), stroomprijs offerte < 90% van jouw prijs per kWh (let op); met gasprijs en belofte maar zonder stroomprijs: wat de offerte voor stroom rekent (gaskosten − belofte), per kWh.
- **Prijs per eenheid (fix-27):** onder Minder gaskosten en Extra stroomkosten staat de gebruikte prijs: in de offertekolom de prijs uit de offerte, anders bedrag ÷ bespaarde m³ of ÷ extra kWh (gemiddelde over de periode).
- **Besparing per jaar** in de tabel = gas goedkoper − stroom duurder − onderhoud. Terugverdientijd = (prijs − subsidie) ÷ die besparing.
- **Controles:** gasverbruik offerte vs. eigen (±10%); beloofde m³ als % van stookgas (>100% fout, >85% let op, gangbaar 60–80%); vermogen: per dag warmtevraag = stookgas × 9,769 × ketelrendement, de warmtepomp levert hooguit vermogen × 24 kWh, dat geeft een bovengrens voor het deel van de verwarming; stroomverbruik niet genoemd, of SCOP > 4,5 (let op); beloofde € vs. doorgerekend (fout als de belofte >15% hoger is en dichter bij alleen de gasbesparing ligt: extra stroom niet meegeteld); onderhoud; terugverdientijd = prijs vóór of na subsidie ÷ beloofde besparing.

## Simulatie: zonnepanelen (fix-18, uitgebreid in fix-21)
Tabblad Simulatie, keuze Zonnepanelen. Rekent per dag met stroomdata in de gekozen periode (laatste 12 maanden of een kalenderjaar) en per klokuur.
- **Vermogen:** aantal panelen × Wp per paneel. Oost-west = de helft van de panelen naar oost (−90°), de helft naar west (+90°).
- **Opwek per uur (werkelijk weer):** instraling op het paneelvlak (`global_tilted_irradiance`, W/m², gemiddelde over het voorgaande uur) van Open-Meteo voor de weerlocatie van het adres, met de ingestelde helling en richting. kWh = W/m² ÷ 1000 × kWp, daarna de verliezen van paneel en omvormer (zie fix-21 hieronder). Alleen coördinaten (0,01°), periode, helling en richting gaan naar Open-Meteo.
- **Opwek per uur (gemiddeld jaar, en voor dagen zonder weerdata):** maandopbrengst voor Midden-Nederland bij zuid 35° (ongeveer 960 kWh per kWp per jaar, inclusief 14% verlies; afgerond naar PVGIS/KNMI De Bilt), verdeeld over de uren met de zonnestand (heldere-hemelinstraling, 45% direct en 55% diffuus licht). Een andere richting of helling verandert de opbrengst naar rato van de berekende instraling op dat vlak.
- **Verbruik per uur:** de meter geeft verbruik per dag. Normaal (werkdagen 7-23 uur) en dal (nacht en weekend) worden elk over hun eigen uren verdeeld met een uurprofiel: gemiddeld gezin (benadert NEDU E1), veel overdag thuis, of vooral 's avonds. Ontbreekt een register, dan wordt het totaal over alle uren verdeeld.
- **Per uur:** direct zelf gebruikt = min(verbruik, opwek); teruggeleverd = opwek − direct gebruikt; van het net = verbruik − direct gebruikt.
- **Waarde:** direct gebruikte kWh × stroomprijs van die dag (eigen prijs, of zoals bij de warmtepomp: leveringstarief uit het contract + energiebelasting + btw). Vanaf 2027 (geen saldering): teruggeleverde kWh × (terugleververgoeding − terugleverkosten). Ter vergelijking met saldering (t/m 2026): teruglevering tot de hoeveelheid die je nog van het net haalt tegen de stroomprijs, de rest tegen de vergoeding, min terugleverkosten.
- **Per jaar:** per kalendermaand opgeschaald naar een volle maand; ontbreken maanden, dan omgerekend naar 12 maanden. Een gat in de data telt dus niet als een maand zonder verbruik.
- **Terugverdienen:** saldo jaar n = −investering + Σ (besparing × (1 − degradatie)^(jaar−1) − onderhoud). De terugverdientijd is het moment waarop het saldo 0 wordt, over de ingestelde levensduur.
- **Varianten:** aantal, richting, helling, paneel- en omvormertype met hun waarden, schaduw, overig verlies, investering en onderhoud per variant (maximaal 8, in localStorage). Periode, verbruikspatroon, prijzen en terugleveren gelden voor alle varianten.
- Niet meegenomen: thuisbatterij en prijsstijgingen. Bevat de stroomdata al teruglevering, dan is het gemeten verbruik al lager door eigen opwek; de app meldt dat.

### Paneel- en omvormertype (fix-21)
Per uur en per richting, met G = instraling op het paneelvlak (W/m²) en T = luchttemperatuur:
- **Zonder verliezen:** kWh = G ÷ 1000 × kWp (bij oost-west per kant de helft).
- **Weinig licht:** × (1 + a × ln(G/1000)), met a = low-lightverlies ÷ ln 5, zodat de factor 1 is bij 1000 W/m² en 1 − low-lightverlies bij 200 W/m² (begrensd tussen 0,6 en 1,02).
- **Warmte:** × (1 + temperatuurcoëfficiënt × (T + 0,032 × G − 25)). Celtemperatuur = lucht + 0,032 °C per W/m² (paneel op een schuin dak). T komt bij werkelijk weer uit Open-Meteo (`temperature_2m`), anders uit het maandgemiddelde van De Bilt met een dag/nacht-slinger.
- **Schaduw en overig:** × (1 − schaduwverlies) × (1 − overig verlies). Schaduwverlies (incl. mismatch) hangt af van de soort omvormer: string 1 / 8 / 20% (geen / een beetje / veel), optimizers en micro's 0,5 / 3,5 / 9%.
- **Omvormer:** rendement η(p) = a − b/p bij belasting p (DC ÷ AC-vermogen), door het Europees rendement bij p = 0,5 en het rendement bij 10% vermogen: b = (Europees − 10%) ÷ 8, a = Europees + 2b. Boven het AC-vermogen (% van de Wp) wordt afgekapt.
- **Gemiddeld jaar:** de maandopbrengst van 960 kWh/kWp wordt teruggerekend met factor 0,882, zo gekalibreerd dat het standaardpaneel (TOPCon, string, geen schaduw, 5% overig) weer ongeveer 960 kWh/kWp geeft. Met gemiddelde uren zijn de effecten van weinig licht en warmte kleiner dan in werkelijkheid.
- **Dakoppervlak:** Wp ÷ (rendement × 1000 W/m²).
- **Investering (indicatie):** aantal × Wp × prijs per Wp + omvormer (vast + per paneel) + aantal × installatie per paneel. De vergelijkingstabellen gebruiken deze indicatie voor elke rij; bovenaan geldt de ingevulde investering (knop "Indicatie overnemen").
- **Vervanging omvormer:** in elk jaar dat een veelvoud is van "vervangen na" en kleiner dan de levensduur gaan de omvormerkosten van het saldo af.
- **Lijst met types:** indicaties december 2026 uit datasheets en Nederlandse prijsvergelijkers. Low-lightwaarden staan zelden op datasheets; waar ze ontbreken zijn ze geschat naar techniek (PERC 4,5%, TOPCon 3,5%, back contact 2,5-3%, HJT 2%).

### Thuisbatterij (fix-22)
- **Opslag:** aantal × kWh × bruikbaar %. **Vermogen:** aantal × kW (laden en ontladen). **Rendement heen en terug** η: laden telt × √η, ontladen ÷ √η.
- **Per uur, op volgorde van de dagen** (de laadtoestand loopt door van dag tot dag, begint leeg): eerst het sluipverbruik (aantal × W) uit de batterij, of van het net als die leeg is. Dan direct gebruik zoals zonder batterij; het overschot laadt de batterij (tot vermogen en ruimte), de rest gaat het net op. Bij een tekort ontlaadt de batterij (tot vermogen en inhoud), de rest komt van het net.
- **Waarde:** (verbruik − van het net) × stroomprijs van die dag + teruggeleverd × (vergoeding − terugleverkosten). Het sluipverbruik van het net telt als extra verbruik.
- **Zelf gebruikt** = (opwek − teruggeleverd) ÷ opwek; **zelf opgewekt** = (direct + uit de batterij) ÷ verbruik. **Cycli** = uit de batterij ÷ bruikbare opslag.
- **Terugverdienen (totaal):** investering panelen + aantal × prijs + installatie; in elk jaar dat een veelvoud is van "vervangen na" (en kleiner dan de levensduur van de panelen) nog eens aantal × prijs.
- **Batterij terugverdiend:** kosten van de batterij tegen de extra besparing (met batterij − zonder), met dezelfde degradatie en vervanging; "niet" als dat niet lukt binnen de levensduur van de panelen.
- Niet meegenomen: laden van het net en handelen op een dynamisch contract, slijtage van de opslag, en dat je verbruik per uur geschat is uit je dagverbruik (met P1- of kwartierdata wordt dit preciezer).
- **Lijst met batterijen:** indicaties december 2026 (fabrikanten, Nederlandse prijsvergelijkers).

## Bekende beperkingen
- Het prijsplafond van 2023 (€1,45/m³ tot 1.200 m³) zit niet in de vergelijking, dus het voordeel over 2023 is waarschijnlijk iets overschat.
- Exports in het oude en het nieuwe formaat berekenen de kosten mogelijk niet precies hetzelfde.

## P1-meter (fix-20)
Bron: kwartierstanden die de SlimmeLezer Mini in Firestore zet (zie docs/p1-meter.md). Code: app/js/p1.js.
- **Dag D:** verbruik = stand om 00:00 op D+1 − stand om 00:00 op D, per register. Tarief 1 = dal, tarief 2 = normaal (afname en teruglevering).
- Ontbreekt 00:00, dan telt de eerste stand binnen het eerste uur; de dag heet dan geschat. Zonder stand van de volgende dag (zoals vandaag) wacht de dag, zodat hij later niet meer verandert.
- **Gas dag/nacht:** dag = stand 23:00 − stand 07:00, nacht = rest. Zonder een van die standen alleen het dagtotaal.
- **Meterwissel:** daalt een register tussen twee kwartieren, dan wordt die dag overgeslagen en gemeld.
- **Per uur:** stand op het hele uur erna − stand op het hele uur; ontbreekt er een, dan blijft dat uur leeg.
- **Samenvoegen:** P1-dagen vullen alleen dagen aan die nog ontbreken; dagen uit een import van de leverancier (met kosten) blijven staan.

## P1-grafieken per dag, week, maand en jaar (fix-35)
Code: `vermogenVanDag` in app/js/p1.js en app/js/overzicht.js.
- **Vermogen (W):** verschil tussen twee opeenvolgende standen × 60.000 / minuten ertussen. Een gat van meer dan 60 minuten of een dalende stand blijft leeg. Kortere pieken dan een kwartier zijn niet te zien.

## Importeren: controleren en bevestigen (fix-36)

- Een gekozen bestand wordt eerst alleen gelezen. De app rekent uit wat er verandert (`app/js/importplan.js`) en slaat pas op na bevestiging.
- Standaard wordt aangevuld: nieuwe dagen erbij, bestaande dagen bijgewerkt. Opnieuw beginnen kies je per import; de app noemt dan hoeveel dagen verdwijnen.
- De vorige gegevens blijven in het geheugen van de pagina, zodat de laatste import ongedaan te maken is.
- De P1-grafiek per week, maand en jaar vult gas en stroom los van elkaar aan: een dag met alleen stroom krijgt gas uit de P1-meter erbij.
- fix-37: staat een dag in het bestand én bij de P1-meter, dan kiest de gebruiker welke bron telt; ze worden nooit opgeteld. Vandaag wordt niet opgeslagen. Een regel die precies dubbel in een bestand staat telt één keer (behalve 02:00 op de dag dat de wintertijd ingaat).
- fix-38: de controlestap splitst het totaal van de laatste maand in het bestand in dagen uit het bestand en overige dagen.

## Overzicht (fix-39)
Code: app/js/overzicht.js. Eén berekening voor alle dagen, uit een import of van de P1-meter.
- **Totaal:** alle bekende dagen in de periode, inclusief vandaag tot nu (P1-meter).
- **Vergelijken:** altijd met een jaar eerder. Dezelfde datums, bij een week dezelfde weekdagen (364 dagen terug). Alleen dagen die voorbij zijn en in beide jaren bekend zijn, tellen mee. Dit geldt ook voor de maandtabel.
- **Stroom of Gas (fix-40):** de keuze bovenaan Verbruik geldt voor het overzicht en voor Jaren vergelijken.
- **Stroomkosten marktprijs (fix-40):** per dag normaal-kWh × gemiddelde marktprijs in de normaaluren (werkdagen 7-23 uur) + dal-kWh × gemiddelde marktprijs in de daluren, incl. btw. Zonder verdeling over normaal en dal: totaal × daggemiddelde. Teruglevering gaat er tegen het daggemiddelde af. Dit is een benadering, want binnen die uren verschilt de prijs. Prijzen: `data/stroomhistorie.json` (EnergyZero); 30-31 oktober 2022 en 18 mei 2023 t/m 23 oktober 2024 ontbreken bij de bron.
- **Totaalprijs (fix-40):** marktprijs + opslag (instelling bij Prijzen) + energiebelasting van dat jaar, incl. btw. Zonder netbeheer, vaste leveringskosten en vermindering energiebelasting. Tot 2027 telt voor de energiebelasting op stroom het verbruik min de teruglevering, daarna al het verbruik. Dagen zonder marktprijs tellen niet mee. Het tabblad Kosten rekent met je contracten en kan dus anders uitkomen.
- **Gaskosten:** alleen dagen met kosten; P1-dagen hebben die niet. De tegel noemt over hoeveel dagen het gaat.
- **m³ per graaddag:** alleen dagen met zowel gas als temperatuur. Temperaturen van de laatste dagen komen later.
- **Ontbrekende dagen:** dagen zonder meting tussen de eerste meting en gisteren (met P1-meter) of de laatste ingelezen dag.
- **Bijwerken:** loopt de opslag achter op gisteren, dan haalt de app elke 5 minuten (hooguit eens per 15 minuten een poging) en bij terugkeer de nieuwe P1-dagen op.

## Dynamisch contract vergelijken (fix-41)
Code: app/js/contractkeuze.js; kaart op Verbruik bij Stroom. Alle bedragen incl. btw.
- **Dagen:** alleen dagen met verbruik én marktprijs, voor beide contracten dezelfde; vandaag telt niet mee.
- **Dynamisch:** marktprijs + kWh × opslag + energiebelasting van dat jaar + vaste leveringskosten (maandbedrag × 12 ÷ 365 per dag).
- **Marktprijs:** zoals Stroomkosten marktprijs (fix-40), maal een factor voor het moment van gebruik. Factor = uurprijs gewogen met het uurprofiel uit zon.js ÷ gewoon gemiddelde, over alle uurprijzen van 2025 en 2026: gemiddeld gezin 1,04 (normaal) en 1,018 (dal), veel overdag thuis 0,996 en 1,001, vooral 's avonds 1,094 en 1,037. Per jaar verschillen deze factoren minder dan 0,02.
- **Huidig tarief:** normaal-kWh × tarief normaal + dal-kWh × tarief dal (leeg = normaal) + energiebelasting + vaste leveringskosten. Tarieven incl. energiebelasting: de energiebelasting van het jaar van invoer (of het beginjaar van het contract) gaat eraf. Elk jaar rekent met het huidige tarief, dus niet met het contract dat je toen had.
- **Omslagpunt:** het leveringstarief zonder energiebelasting waarbij beide even duur zijn.
- **Conclusie:** onder € 25 per jaar heet het "ongeveer even duur". Wijzen de laatste 90 dagen de andere kant op dan de 12 maanden, dan staat dat erbij.
- **Niet meegenomen:** netbeheer en vermindering energiebelasting (bij elk contract gelijk), welkomstkorting, opzegvergoeding, en verbruik verschuiven naar goedkope uren. Vanaf 2027 (geen saldering) klopt de kant van het vaste contract niet voor wie teruglevert.
- **Opslag:** de invoer staat bij het adres (`kosten.stroomVergelijk`), lokaal of in Firestore. Zonder invoer komt het voorstel uit het contract dat vandaag geldt.
