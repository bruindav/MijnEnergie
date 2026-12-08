<!-- fix-1, bijgewerkt in fix-2, fix-3, fix-9 (publieke tarieven nu in app/data/publiek) en fix-19 (Help en Disclaimer en privacy) -->
# MijnEnergie

Houd je energieverbruik bij en maak het inzichtelijk: per dag, week, maand en jaar, vergeleken met andere jaren en met het weer. Later ook prijzen (vast tegenover dynamisch) en stroom via de P1-meter.

## Gebruiken

De app staat online op **https://bruindav.github.io/MijnEnergie/** (GitHub Pages, bijgewerkt bij elke merge naar `main`). Je hoeft niets te installeren of te starten.

Uitleg staat op de [Help-pagina](https://bruindav.github.io/MijnEnergie/help.html); zie ook [Disclaimer en privacy](https://bruindav.github.io/MijnEnergie/privacy.html).

Kies **Gegevens → Bestanden kiezen** en selecteer de exports van je leverancier (Excel .xlsx of CSV, meerdere tegelijk). Je kunt ook eerst **Voorbeelddata laden**.

## Je gegevens

- **Zonder inloggen** staan je gegevens in een lokale database in je eigen browser. Er gaat niets naar een server. Met **Backup downloaden** en **Backup terugzetten** bewaar je ze en zet je ze over naar een ander apparaat.
- **De eigenaar** van deze installatie logt in met Google en bewaart zijn gegevens in zijn eigen Firebase-project. Andere accounts krijgen daar geen toegang toe (zie `docs/ontwerp.md`).

## Lokaal ontwikkelen

```bash
cd app && python3 -m http.server 8000   # open http://localhost:8000
```

## Mappen

| Map | Inhoud |
|---|---|
| `app/` | de webapp |
| `scripts/` | Python-scripts om exports van de leverancier om te zetten |
| `app/data/publiek/` | publieke reeksen (CBS-tarieven, energiebelasting) |
| `firebase/` | Firestore-regels voor de cloudopslag van de eigenaar |
| `docs/` | ontwerp, rekenregels en de overdracht van het eerdere gasdashboard |

## Licenties

d3 (ISC) en de Firebase JS SDK (Apache-2.0) staan in `app/vendor/`, met hun licenties.
