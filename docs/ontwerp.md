<!-- fix-1 -->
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

## Architectuur (fix-1)

- **Statische webapp** in `app/` (HTML, CSS, JavaScript-modules). Geen server en geen buildstap; kan op GitHub Pages of lokaal draaien.
- **d3 v7.9.0** staat lokaal in `app/vendor/`, zodat de app geen externe bronnen laadt (CSP `default-src 'self'`).
- **Rekenwerk in de browser** (`app/js/bereken.js`), volgens `docs/rekenregels.md`.
- **Importscripts** (`scripts/`, Python) zetten exports van de leverancier en KNMI-temperaturen om naar één CSV per dag. Later kan de app dit zelf.

## Opslag

Eis (dave, 5-12-2026): Firebase als database, maar het moet ook lokaal kunnen, met backup. Dave's data staat in zijn database; als iemand anders de app gebruikt, komen diens gegevens **niet** in dave's database.

Ontwerp:

1. De app praat alleen met een **opslaglaag** (`app/js/opslag.js`) met `laad()`, `bewaar(dataset, data)` en `wis()`.
2. **Lokaal** (fix-1): `LokaleOpslag` bewaart alles in de browser (localStorage) van dit apparaat. Er gaat niets naar een server.
3. **Backup** (fix-1): *Backup downloaden* maakt een JSON-bestand (`formaat: mijnenergie-backup`, `versie: 1`). *Backup terugzetten* controleert het bestand net zo streng als een import en vraagt eerst om bevestiging.
4. **Firebase** (latere fix): `FirebaseOpslag` met dezelfde interface.
   - Er staat **geen Firebase-configuratie in de code of de repo**. Elke gebruiker kiest in *Gegevens* voor "alleen op dit apparaat" of vult de configuratie van **zijn eigen** Firebase-project in. Dave gebruikt zijn eigen project; een andere gebruiker heeft daar geen toegang toe en komt er ook niet in terecht.
   - Inloggen met Firebase Authentication. Firestore-regels laten alleen de eigenaar lezen en schrijven: `match /gebruikers/{uid}/{document=**} { allow read, write: if request.auth.uid == uid; }`.
   - Ook bij Firebase blijft de backupknop beschikbaar, en lokaal en Firebase kunnen naar elkaar worden overgezet via een backup.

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

Gepland:
- `stroom_dagen` / `stroom_uren`: kWh levering en teruglevering, dal en piek, kosten (bron: export of P1 via Sparky/Stedin).
- `gas_uren`: uurwaarden, voor dag/nacht- en uurprofielen.
- `prijzen`: CBS-tarief per maand, energiebelasting per jaar, dagprijzen (historie van de actuele prijs).
- `contract`: leverancier, soort (vast/dynamisch), opslag, vaste kosten, van/tot. Zo blijft de geschiedenis bruikbaar na een overstap.

## Privacy

De repo is publiek. Daarom staat er **geen** eigen verbruiksdata, EAN-code of klantnummer in. `.gitignore` sluit exports en `data/prive/` uit. De voorbeelddata in `app/voorbeelddata/` heeft verzonnen verbruik, met echte KNMI-temperaturen.

## Planning

| Fix | Inhoud |
|---|---|
| fix-1 | basis-app, tabblad Verbruik (gas), import van een dag-CSV, lokale opslag + backup, documentatie, opgeschoonde scripts |
| fix-2 | tabblad Gasprijs: kale marktprijs, jouw prijs, vast tarief (CBS of eigen, onthouden), voordeel; actuele prijs |
| fix-3 | Firebase-opslag (eigen project per gebruiker), inloggen |
| later | exports van de leverancier direct in de app inlezen (xlsx), stroom en P1, historie van dagprijzen, afweging hybride warmtepomp |
