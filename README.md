<!-- fix-1 -->
# MijnEnergie

Houd je energieverbruik bij en maak het inzichtelijk: per dag, week, maand en jaar, vergeleken met andere jaren en met het weer. Later ook prijzen (vast tegenover dynamisch) en stroom via de P1-meter.

## Starten

De app is statisch (geen server, geen buildstap). Omdat hij JavaScript-modules gebruikt, moet hij via een (lokale) webserver geopend worden:

```bash
cd app
python3 -m http.server 8000
# open http://localhost:8000
```

Kies daarna **Gegevens → Voorbeelddata laden**, of laad je eigen CSV (zie `scripts/README.md`).

## Je gegevens

Je gegevens blijven **in je eigen browser**. Er gaat niets naar een server. Via **Gegevens → Backup downloaden** bewaar je ze als bestand, en met **Backup terugzetten** zet je ze terug, ook op een ander apparaat. Opslag in je eigen Firebase-project volgt in een latere versie (zie `docs/ontwerp.md`).

## Mappen

| Map | Inhoud |
|---|---|
| `app/` | de webapp |
| `scripts/` | Python-scripts om exports van de leverancier om te zetten |
| `data/publiek/` | publieke reeksen (CBS-tarieven, energiebelasting) |
| `docs/` | ontwerp, rekenregels en de overdracht van het eerdere gasdashboard |

## Licenties

d3 (ISC) staat in `app/vendor/`, met de licentie in `LICENSE-d3.txt`.
