<!-- fix-33: wachtrij met opnieuw proberen en diagnose op de webpagina. -->
<!-- fix-31: logboek op afstand (api met encryptiesleutel, web_server met inlog) toegevoegd. -->
<!-- fix-30: stappen afgestemd op de installatie onder Windows; uitgebreide uitleg in app/help.html#p1-mini. -->
<!-- fix-20: P1-meter koppelen (SlimmeLezer Mini schrijft rechtstreeks naar Firestore). -->
# P1-meter koppelen

Een **SlimmeLezer Mini** (ESP32-C3, ca. €27) in de P1-poort van de slimme meter leest elke seconde de meter uit en schrijft **elk kwartier de meterstanden** rechtstreeks naar je eigen Firestore. Er is geen server, laptop, Home Assistant of abonnement nodig. De app rekent de standen om naar verbruik per uur en per dag.

```
slimme meter --P1--> SlimmeLezer Mini --wifi/HTTPS--> Firestore gebruikers/{uid}/p1/{dag} <-- app (na inloggen)
```

Ontwerp en afwegingen: zie het ontwerpdocument "MijnEnergie – Ontwerp P1-meter koppeling" (8 december 2026).

## Wat je nodig hebt
- SlimmeLezer Mini (https://www.zuidwijk.com/product/slimmelezer-mini/). Op een DSMR 5-meter krijgt hij stroom uit de P1-poort.
- Zit er al een apparaat in de P1-poort (bijvoorbeeld een Chargee Sparky), gebruik dan een **passieve P1-splitter** (bijv. Earn-E P1-poortsplitter): meterkabel in de ingang, het andere apparaat en de Mini op de uitgangen. Passief is genoeg als de andere apparaten een eigen voeding hebben. De kabel is RJ12, geen netwerkkabel (RJ45).
- Een Windows-pc met Python (vinkje "Add python.exe to PATH") en een USB-C-datakabel, eenmalig om de firmware te zetten.

Stap-voor-stap uitleg voor niet-programmeurs, met probleemoplossing: de helppagina van de app, sectie **SlimmeLezer Mini installeren** (`app/help.html#p1-mini`).

## 1. Geheime sleutel en Firestore-regels
1. Maak een lange willekeurige sleutel (minstens 32 letters en cijfers), bijvoorbeeld met een wachtwoordgenerator.
2. Kopieer `firebase/firestore.rules`, vervang `EIGENAAR_UID` (twee keer) door je User UID (Firebase → Authentication → Users, of in de app Gegevens → Opslag) en `P1_SLEUTEL` door de sleutel.
3. Plak het resultaat in de Firebase-console bij **Firestore → Regels** en klik **Publiceren**.
4. Zet de sleutel en je UID **niet** in de repo.

## 2. Firmware op de Mini zetten
1. `pip install esphome`
2. Zet in één map alleen `esphome/mijnenergie-p1.yaml` en `esphome/secrets.voorbeeld.yaml` (op GitHub: Download raw file), de laatste opgeslagen als `secrets.yaml`.
3. Vul in `secrets.yaml` in: wifi, UID, API-sleutel (uit `app/js/firebase-config.js`), p1-sleutel, `ap_password` (noodnetwerk als wifi niet lukt) en `ota_password` (beveiligt updates via wifi). De laatste twee verzin je zelf.
4. Sluit de Mini met USB-C aan en voer **in die map** uit: `python -m esphome run mijnenergie-p1.yaml` (of `py -m esphome …`; zonder `esphome/` voor de bestandsnaam). De eerste compile duurt minuten. Latere updates gaan via wifi met hetzelfde commando.
5. Steek de Mini in de splitter. Na het eerste volle kwartier verschijnen metingen bij Gegevens → P1-meter. In het logboek (`python -m esphome logs mijnenergie-p1.yaml`) zie je elk kwartier "Kwartier … opgeslagen".

## Logboek op afstand (fix-31)
De firmware heeft een versleutelde `api` (sleutel `api_sleutel`) en een webpagina met inlog (`web_gebruiker`, `web_wachtwoord`). Zoek het IP-adres van de Mini in de router (mDNS `mijnenergie-p1.local` werkt niet tussen het IoT- en hoofdnetwerk van een Deco):
- Bijwerken via wifi: `python -m esphome run mijnenergie-p1.yaml --device <IP>`
- Logboek: `python -m esphome logs mijnenergie-p1.yaml --device <IP>`, of in de browser `http://<IP>/` (met knop "Nu naar Firestore sturen").
Elke minuut staat er een P1-statusregel in het logboek; bij een Firestore-fout de HTTP-status en het antwoord. Uitleg: `app/help.html#p1-logboek`.

Vanaf fix-33 gaat elk kwartier eerst in een wachtrij in het geheugen (max. 192 = 2 dagen) en wordt het pas na HTTP 200 verwijderd; bij geen verbinding opnieuw na 1 min, bij een Firestore-fout na 5 min. Diagnose op de webpagina: Laatste verzending, Wachtrij, Bedrijfstijd, Herstartreden, Vrij geheugen.

De oorspronkelijke firmware van de fabrikant (voor Home Assistant) is altijd terug te zetten via https://www.zuidwijk.com/esphome/.

## 3. In de app
Log in met Google en open **Gegevens → P1-meter**. Bij elke keer inloggen vult de app nieuwe volledige dagen automatisch aan; de knop **Bijwerken uit P1-meter** doet dat direct. Onder **Per uur** zie je stroom (van het net en teruggeleverd) en gas per uur voor een gekozen dag, ook voor vandaag.

## Gegevens in Firestore
`gebruikers/{uid}/p1/{JJJJ-MM-DD}`:
```json
{ "sleutel": "…", "kwartieren": { "q0915": { "t1": 5123.456, "t2": 6234.5, "r1": 100.0, "r2": 200.1, "gas": 1500.123 } } }
```
- `t1`/`t2`: afname tarief 1 (dal) en 2 (normaal), kWh-stand. `r1`/`r2`: teruglevering, kWh-stand. `gas`: m³-stand.
- Eén document per dag, één veld per kwartier (lokale tijd): ca. 96 schrijfacties per dag, ruim binnen de gratis limiet van Firebase.
- Standen in plaats van verschillen: een gemist kwartier kost alleen detail, geen verbruik.
- De dongle mag alleen aanmaken en aanvullen in `p1`, met de juiste sleutel. Lezen en wissen kan alleen de eigenaar.

## Testen zonder dongle
- Rekenregels: `node scripts/test_p1.mjs` (gesimuleerde kwartierstanden, gemiste metingen, meterwissel, zomertijd).
- Firestore-regels en het verzoek van de dongle: zie de kop van `scripts/test_p1_regels.mjs` (Firestore-emulator, Java nodig).
- De ESPHome-configuratie is gecontroleerd met `esphome config` (versie 2026.11.2). Compileren en het echte schrijven naar Firestore zijn pas met de Mini te testen.

## Beperkingen
- Geen internet: dat kwartier gaat verloren (de standen erna kloppen weer).
- Bij de overgang naar wintertijd worden de kwartieren van 02:00-03:00 één keer overschreven.
- P1-gegevens horen bij het eerste adres.
