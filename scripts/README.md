<!-- fix-1, bijgewerkt in fix-3 -->
> **Sinds fix-3 niet meer nodig:** de app leest Excel- en CSV-exports zelf in (Gegevens → Bestanden kiezen). Deze scripts blijven staan als naslag.

# Importscripts

Zetten exports van de leverancier en KNMI-temperaturen om naar één CSV per dag, die je in de app laadt via **Gegevens → CSV kiezen**.

Nodig: Python 3.9+ en `pip install openpyxl`.

**Zet je exports en uitvoer niet in deze repo** (die is publiek). Werk bijvoorbeeld in een map `data/prive/`; die wordt door `.gitignore` uitgesloten.

```bash
# 1. Oud verbruiksoverzicht (uurwaarden, kolom "Verbruik (€)")
python3 scripts/1_oud_overzicht_per_dag.py data/prive/Verbruiksoverzicht.xlsx --uit data/prive/dagen_oud.json

# 2. Nieuwe exports (uurwaarden, kolom "Marktprijskosten"); meerdere tegelijk mag
python3 scripts/2_nieuwe_exports_per_dag.py data/prive/export_*.xlsx --uit data/prive/dagen_nieuw.json

# 3. KNMI-daggegevens ophalen: https://daggegevens.knmi.nl, station 260 (De Bilt), variabelen TG, TN, TX.
#    Bewaar als tekst met per regel: JJJJMMDD TG TN TX

# 4. Samenvoegen
python3 scripts/3_samenvoegen_met_knmi.py --oud data/prive/dagen_oud.json --nieuw data/prive/dagen_nieuw.json \
    --nieuw-vanaf 2026-04-03 --knmi data/prive/knmi_*.txt --uit data/prive/gasverbruik_per_dag.csv
```

Controleer na stap 2 de melding over dagen met 0 m³: in de overdracht gaf de nieuwe export voor 1 en 2 april 2026 alleen nullen. Daarom komt 1 april uit het oude overzicht (`--nieuw-vanaf 2026-04-03`) en ontbreekt 2 april.

`maak_voorbeelddata.py` maakt de voorbeelddata van de app (verzonnen verbruik, echte KNMI-temperaturen).
