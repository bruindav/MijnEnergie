<!-- fix-41: planning bijgewerkt. -->
<!-- fix-40 en fix-39: planning bijgewerkt. -->
<!-- fix-20: paragraaf P1-meter. -->
<!-- fix-1, bijgewerkt in fix-2 t/m fix-18 -->
# Ontwerp MijnEnergie

## Doel

Een webapp om je energieverbruik bij te houden en te begrijpen, los van je energieleverancier:

- uur- en dagdata inlezen (eerst importbestanden, later via de P1-poort van de slimme meter);
- verbruik per uur, dag, week, maand en jaar, en periodes en jaren met elkaar vergelijken;
- de relatie tussen weer (temperatuur) en verbruik laten zien;
- gemiddelde gas- en stroomprijzen per dag, maand en jaar: vast contract (CBS-gemiddelde) en dynamisch, met en zonder belastingen;
- de actuele gas- en stroomprijs;
- je geschiedenis behouden als je van leverancier wisselt.

## Werkwijze en rollen

Elke wijziging komt op een eigen branch `fix-N` en gaat na akkoord van dave naar `main`.
Elke fix wordt bekeken vanuit drie rollen:

| Rol | Let op |
|---|---|
| Ontwerp | functionele eisen, rekenregels, datamodel, wat wel/niet in deze fix |
| Bouw | goede en veilige code: invoer controleren, geen `innerHTML` met gebruikersdata, strikte CSP, geen externe CDN's |
| UI | heldere schermen: één boodschap per blok, uitklapbare onderdelen, werkt op telefoon, licht en donker |

## Architectuur

- **Statische webapp** in `app/` (HTML, CSS, JavaScript-modules), zonder server en zonder buildstap.
- **Online via GitHub Pages** (fix-2): `.github/workflows/pages.yml` zet `app/` online bij elke merge naar `main`. Je hoeft niets op een laptop te starten.
- **d3 v7.9.0** en de **Firebase SDK 13.4.0** staan lokaal in `app/vendor/`, zodat de app geen code van een CDN laadt. De CSP staat verder alleen de diensten van Google en Firebase toe die nodig zijn voor inloggen en Firestore.
- **Rekenwerk in de browser** (`app/js/bereken.js`), volgens `docs/rekenregels.md`.
- **Importeren in de app** (fix-3): `import.js` leest Excel (.xlsx, via de eigen lezer `xlsx.js` zonder externe bibliotheek) en CSV, meerdere bestanden tegelijk. Het formaat wordt herkend aan de tijdstipkolom en de kopteksten (verbruik in m³, kosten via "Marktprijskosten" of "Verbruik (€)", "Geschat"), met de vaste kolomposities uit de oude scripts als terugval. Uurwaarden worden per dag opgeteld.
- **Samenvoegen:** nieuwe dagen worden toegevoegd en dubbele dagen bijgewerkt. Een nieuwe dag met 0 m³ overschrijft geen bestaande dag met verbruik. Voorbeelddata wordt nooit met echte data gemengd.
- **Temperaturen:** ontbrekende daggemiddelde, minimum- en maximumtemperaturen worden aangevuld via Open-Meteo (historische weerdata voor De Bilt, zonder sleutel). Er gaan alleen datums en een vaste coördinaat heen. Bestaande KNMI-temperaturen blijven staan.
- **Importscripts** (`scripts/`, Python) zijn niet meer nodig; ze blijven staan als naslag.

## Opslag

Eis (dave, 5-12-2026): geen server op een laptop. Voor dave staat de data in Firebase. Andere gebruikers krijgen een lokale database met import/export voor backup, en hun data komt nooit in dave's database.

| Wie | Waar | Hoe |
|---|---|---|
| eigenaar (dave) | Firestore in zijn eigen Firebase-project | inloggen met Google; de regels in `firebase/firestore.rules` laten alleen zijn gebruikers-ID toe |
| iedereen anders | IndexedDB in de eigen browser | zonder inloggen; backup downloaden en terugzetten (JSON) |

- De app praat alleen met een **opslaglaag** met `laad()`, `bewaar(dataset, data)` en `wis()`: `LokaleOpslag` (`opslag.js`) en `FirebaseOpslag` (`firebase.js`).
- `app/js/firebase-config.js` bevat de web-configuratie van dave's Firebase-project. Die gegevens zijn niet geheim; de beveiliging zit in het inloggen en in de regels. Met `null` werkt een installatie alleen lokaal.
- Logt iemand anders in, dan weigert Firestore de toegang. De app meldt dat, logt uit en blijft lokaal werken.
- Indeling in Firestore: `gebruikers/{uid}` (`datasets.{naam}`: bron, bijgewerkt, jaren) en `gebruikers/{uid}/{dataset}/{jaar}` (rijen), met dataset `gas_dagen` of `stroom_dagen`. Per jaar één document, ruim onder de grens van 1 MB.
- **Overzetten:** de knop *Lokale gegevens naar de cloud kopiëren*, of een backup downloaden en terugzetten.
- **Migratie:** data uit fix-1 (localStorage) wordt bij de eerste start automatisch naar IndexedDB verplaatst.
- **Adressen (fix-10):** elk adres heeft eigen datasets. Het eerste adres (id `hoofd`) gebruikt de plek van vóór fix-10, dus bestaande gegevens vallen er zonder migratie onder. Lokaal: sleutels `gas_dagen` (hoofd) en `<adresId>/gas_dagen`, adreslijst onder `_adressen`. Firestore: hoofd onder `gebruikers/{uid}`, andere adressen onder `gebruikers/{uid}/adressen/{adresId}` (zelfde indeling), adreslijst in `gebruikers/{uid}/instellingen/adressen`. De Firestore-regels hoeven niet te veranderen. Inladen, backup en wissen werken op het gekozen adres; "lokaal naar cloud" kopieert alle adressen. De gasprijsinstellingen gelden voor alle adressen. Sinds fix-12 heeft elk adres een eigen plek voor het weer (`locatie` {naam, lat, lon} in de adreslijst, afgerond op 0,01°); zonder plek geldt De Bilt.

### Eenmalige inrichting Firebase (eigenaar)
1. Maak een project aan op console.firebase.google.com (Spark-abonnement).
2. Zet Authentication → Sign-in method → **Google** aan. Voeg bij *Authorized domains* `bruindav.github.io` toe.
3. Maak een Firestore-database aan (regio europe-west).
4. Projectinstellingen → Je apps → Web-app: zet het `firebaseConfig`-blok in `app/js/firebase-config.js`.
5. Log één keer in via de app. De app toont onder Gegevens je gebruikers-ID. Zet dat ID in `firebase/firestore.rules` op de plek van `EIGENAAR_UID` en plak de regels in de console bij Firestore → Regels.

## P1-meter (fix-20)
Een SlimmeLezer Mini met eigen ESPHome-config (`esphome/mijnenergie-p1.yaml`) schrijft elk kwartier de meterstanden via de Firestore REST-API naar `gebruikers/{uid}/p1/{dag}`. De dongle logt niet in; de Firestore-regels laten alleen aanmaken/aanvullen toe met een geheime sleutel die alleen in de console en op de dongle staat. De app leest die documenten na het inloggen, rekent ze om (`app/js/p1.js`) en vult ontbrekende dagen bij gas en stroom aan. Rechtstreeks uitlezen vanuit de browser is bewust niet gekozen: het werkt alleen thuis, in Chrome/Edge, en bouwt geen geschiedenis op. Zie `docs/p1-meter.md`.

## Datamodel

Eén dataset per energiedrager en resolutie. In fix-1 alleen `gas_dagen`.

`gas_dagen`: één rij per dag

| veld | eenheid | verplicht | toelichting |
|---|---|---|---|
| datum | JJJJ-MM-DD | ja | lokale datum (Europe/Amsterdam) |
| m3 | m³ | ja | totaal van de dag |
| m3_dag, m3_nacht | m³ | nee | dag = 07:00–23:00, nacht = 23:00–07:00 |
| euro | € | nee | variabele marktprijs per uur × verbruik, incl. btw, zonder opslag en EB |
| temp_gem, temp_min, temp_max | °C | nee | KNMI, daggemiddelde, minimum en maximum |
| geschat_uren | aantal | nee | uren die de leverancier heeft geschat |

Afgeleid in de app (niet opgeslagen): `jaar`, `maand`, `week` (ISO), `graaddagen`.

`stroom_dagen` (fix-6): één rij per dag met `datum`, `kwh_normaal`, `kwh_dal`, `terug_normaal`, `terug_dal`, `geschat` (0/1) en `temp_gem/min/max`. Bron: meterstandenbestanden (zie rekenregels). In de weergave wordt stroom omgezet naar dezelfde velden als gas (verbruik, deel 1/2), zodat alle grafieken en tabellen voor beide dragers werken (`app/js/drager.js`).

Gepland:
- `stroom_uren`: uurwaarden en kosten (bron: export of P1 via Sparky/Stedin).
- `gas_uren`: uurwaarden, voor dag/nacht- en uurprofielen.
- `prijzen`: CBS-tarief per maand, energiebelasting per jaar, dagprijzen (historie van de actuele prijs).
- `contract`: leverancier, soort (vast/dynamisch), opslag, vaste kosten, van/tot. Zo blijft de geschiedenis bruikbaar na een overstap.

## Privacy

De repo is publiek. Daarom staat er **geen** eigen verbruiksdata, EAN-code of klantnummer in. `.gitignore` sluit exports en `data/prive/` uit. De voorbeelddata in `app/voorbeelddata/` heeft verzonnen verbruik, met echte KNMI-temperaturen.

## Planning

| Fix | Inhoud |
|---|---|
| fix-1 | basis-app, tabblad Verbruik (gas), import van een dag-CSV, backup, documentatie, opgeschoonde scripts |
| fix-2 | online via GitHub Pages; lokale database (IndexedDB); inloggen + Firestore voor de eigenaar |
| fix-3 | exports van de leverancier (xlsx/csv, meerdere tegelijk) direct in de app inlezen en samenvoegen; temperaturen via Open-Meteo |
| fix-4 | versiestempel bij publicatie, zodat browsers geen oude bestanden uit de cache gebruiken |
| fix-5 | jaarkeuze bij de kerncijfers; onvolledig jaar tegen dezelfde periode een jaar eerder |
| fix-6 | meterstanden importeren (stroom en gas); stroom als tweede drager in Verbruik, opslag en backup |
| fix-7 | maandletter in elke staaf bij de weergave per maand |
| fix-8 | app-icoon (favicon en beginscherm telefoon) met webmanifest |
| fix-9 | tabblad Gasprijs: kale marktprijs, jouw prijs, vast tarief (CBS of eigen), voordeel; actuele dagprijs (dagelijks opgehaald); info-knop met gemiddelde gasprijs bij de kerncijfers |
| fix-10 | meerdere adressen (bijv. ook een familielid): keuze bovenin, beheer onder Gegevens, gegevens per adres gescheiden |
| fix-11 | actuele gasprijs ook als totaalprijs (incl. opslag, energiebelasting en btw), ook als lijn in de grafiek |
| fix-12 | weerlocatie per adres (plaats of postcode) en temperaturen opnieuw ophalen |
| fix-13 | adressenblok overzichtelijker; temperaturen ook bij exports met dagen in de toekomst; toekomstige en lege beginperiode weglaten |
| fix-14 | tabblad Kosten: kosten per maand naar onderdeel (verbruik, opslag, energiebelasting, vaste kosten, vermindering, btw) en vergelijking met vast tarief; tarieven per adres |
| fix-15 | contracten per periode per adres (leverancier, vast/dynamisch, tarieven, vaste leveringskosten), netbeheer per netbeheerder en jaar uit een tabel |
| fix-16 | voettekst met fixnummer; uitleg graaddagen en m³ per graaddag via info-knop |
| fix-17 | tabblad Simulatie: hybride warmtepomp met instelbare gasbesparing, SCOP en investering; kosten nu vs met warmtepomp en terugverdientijd |
| fix-18 | Simulatie: zonnepanelen. Aantal, Wp, richting, helling, verlies en degradatie instelbaar; opwek per uur (werkelijk weer via Open-Meteo of gemiddeld jaar) naast het geschatte eigen verbruik per uur; direct gebruikt vs teruggeleverd per seizoensdag en per maand; besparing zonder saldering (vanaf 2027) en met saldering; varianten vergelijken; terugverdientijd met degradatie |
| fix-39 | Verbruik: P1-kaart, kerncijfers en periodegrafiek samengevoegd tot één overzicht, steeds naast vorig jaar; P1-dagen ook aanvullen als de app open blijft |
| fix-40 | Verbruik: keuze Stroom of Gas; tegels Stroomkosten (marktprijs en totaalprijs) en Gaskosten (totaalprijs); stroomprijs per dag vanaf 2022 |
| fix-41 | Verbruik, Stroom: kaart die dynamisch vergelijkt met je huidige tarief, per maand en per jaar, met omslagpunt |
| later | P1 (verbruik per uur/kwartier), thuisbatterij in de zonnesimulatie, historie van dagprijzen, meer scenario's (volledige warmtepomp, ander contract) |
