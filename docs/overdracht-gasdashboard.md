<!-- fix-1, bijgewerkt in fix-9 (pad tarieven) -->
# Overdracht: eerder gasverbruik-dashboard

Samenvatting van het eerdere dashboard (een claude.ai-artifact, stand 5 december 2026). Dat dashboard is het uitgangspunt voor MijnEnergie. Persoonlijke gegevens (verbruik, EAN-code, klantnummer, adres) zijn hier bewust weggelaten, omdat deze repo publiek is.

## Wat het dashboard deed

**Tab Verbruik** (in fix-1 nagebouwd)
- Kerncijfers van het laatste volle jaar tegenover het jaar ervoor: m³, €, graaddagen, m³ per graaddag.
- Verbruik en temperatuur per dag/week/maand/jaar, te filteren per jaar.
- Zelfde maand in verschillende jaren (m³, m³ per graaddag, gem. temperatuur, €).
- Tabel "één maand naast elkaar" met verschil t.o.v. vorig jaar en nachtverbruik.
- Tabel per jaar.
- Spreiding temperatuur tegen verbruik per dag.

**Tab Gasprijs** (gepland voor fix-2)
- Actuele gasprijs (dagprijs, elke ochtend bijgewerkt) en een knop naar een prijsbron.
- Gemiddelde gasprijs: kale marktprijs, jouw prijs, vast tarief en het voordeel t.o.v. vast, per dag/week/maand/jaar plus tabellen.
- Keuzes: leveringstarief of totaalprijs incl. energiebelasting; vergelijken met het CBS-gemiddelde of een eigen vast tarief.

## Databronnen
- Verbruiksoverzicht van de leverancier (uurwaarden; oud formaat met kolom "Verbruik (€)", nieuw formaat met kolom "Marktprijskosten").
- KNMI De Bilt (station 260): daggemiddelde, minimum- en maximumtemperatuur.
- CBS 85592NED: gemiddeld leveringstarief gas per maand (`app/data/publiek/cbs_leveringstarief.csv`).
- Actuele dagprijs gas (TTF day-ahead), bijvoorbeeld via jeroen.nl.

## Nieuwe export toevoegen
Zie `scripts/README.md`.

## Open punten uit de overdracht
- Elektriciteit toevoegen (slimme meter, P1-dongle).
- December-export toevoegen, zodat 2026 een volledig jaar wordt.
- Eigen vast tarief als standaard onthouden.
- Historie van de dagelijkse actuele prijs bijhouden.
- Afweging hybride warmtepomp: totaalprijs per m³ als invoer.
- De dagelijkse prijs-update draait nog voor het oude dashboard; MijnEnergie haalt de dagprijs sinds fix-9 zelf op bij elke publicatie.
