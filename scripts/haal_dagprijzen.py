#!/usr/bin/env python3
# fix-40: houdt de stroomprijs per dag bij (gemiddeld, normaaluren, daluren) voor de stroomkosten in het overzicht (optie
#         --historie). Begint met de reeks in app/data/publiek/stroomhistorie.json, vult aan met de vorige publicatie en
#         haalt alleen ontbrekende dagen van de laatste maanden op.
# fix-29: haalt ook de stroomprijs per uur op (gisteren, vandaag, morgen) voor "Actuele stroomprijs" (optie --stroom).
# fix-28: EnergyZero heeft de oude API (api.energyzero.nl/v1/energyprices) uitgezet; die gaf sinds 10-12-2026
#         alleen nog "400 Bad Request". Nu de nieuwe publieke API (public.api.energyzero.nl/public/v1/prices),
#         die één dag per verzoek geeft. Lukt geen enkele bron, dan blijft de laatst gepubliceerde reeks staan
#         (optie --vorige), zodat de app de laatst bekende prijs met datum kan tonen in plaats van "niet beschikbaar".
# fix-9: haalt de gasprijs per gasdag (06:00-06:00) van de afgelopen weken op, voor het tabblad Gasprijs.
# Draait in de Pages-workflow (dagelijks en bij elke publicatie) en schrijft een klein JSON-bestand
# naast de app, zodat de browser niets van een andere site hoeft op te halen (strenge CSP).
# Bronnen (publiek, zonder sleutel): EnergyZero (nieuwe publieke API sinds fix-28, één prijs per gasdag), met easyEnergy als reserve.
# Gecontroleerd 5-12-2026: EnergyZero gaf €0,79/m³ excl. btw bij TTF ~€79/MWh (≈ €0,77/m³), dus kale marktprijs.
# Faalt nooit hard: zonder bruikbare prijzen wordt er niets geschreven en toont de app "niet beschikbaar".
#
# Gebruik: python3 scripts/haal_dagprijzen.py <uitvoerbestand> [dagen] [--vorige <oud bestand>] [--vergelijk]
#         [--stroom <uitvoerbestand stroom> [--stroom-vorige <oud bestand>]]
#         [--historie <uitvoerbestand> --historie-basis <bestand in de repo> [--historie-vorige <oud bestand>]]
import json
import re
import sys
import urllib.error
import urllib.request
from datetime import datetime, timedelta, timezone
from statistics import mean
from zoneinfo import ZoneInfo

AMS = ZoneInfo("Europe/Amsterdam")
MIN_PRIJS, MAX_PRIJS = 0.02, 5.0  # €/m³ excl. btw; daarbuiten is het vrijwel zeker een fout
TIMEOUT = 15


def haal_json(url):
    req = urllib.request.Request(url, headers={"User-Agent": "MijnEnergie-dagprijs/1.0", "Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=TIMEOUT) as r:
        return json.load(r)


def lees_tijd(s):
    s = s.strip().replace("Z", "+00:00")
    t = datetime.fromisoformat(s)
    return t if t.tzinfo else t.replace(tzinfo=timezone.utc)


def gasdag(t):
    """Een gasdag loopt van 06:00 tot 06:00 Nederlandse tijd."""
    return (t.astimezone(AMS) - timedelta(hours=6)).date().isoformat()


def per_gasdag(punten):
    groepen = {}
    for t, prijs in punten:
        if prijs is None or not (MIN_PRIJS <= prijs <= MAX_PRIJS):
            continue
        groepen.setdefault(gasdag(t), []).append(prijs)
    return [{"datum": d, "prijs": round(mean(p), 5)} for d, p in sorted(groepen.items())]


def energyzero(van, tot):
    """fix-28: nieuwe API, één gasdag-verzoek per kalenderdag (datum als dd-mm-jjjj, Nederlandse tijd)."""
    punten, fouten = [], 0
    dag, eind = van.astimezone(AMS).date(), tot.astimezone(AMS).date()
    while dag <= eind:
        url = ("https://public.api.energyzero.nl/public/v1/prices"
               f"?energyType=ENERGY_TYPE_GAS&date={dag:%d-%m-%Y}&interval=INTERVAL_DAY")
        try:
            data = haal_json(url)
            for p in data.get("base", []):
                waarde = p.get("price", {}).get("value") if isinstance(p.get("price"), dict) else p.get("price")
                punten.append((lees_tijd(p["start"]), float(waarde)))
        except urllib.error.HTTPError as fout:
            if fout.code != 404:  # 404 = (nog) geen prijs voor die dag, bijvoorbeeld morgen
                fouten += 1
        except (urllib.error.URLError, ValueError, KeyError, TypeError):
            fouten += 1
        if fouten >= 5 and not punten:
            raise RuntimeError(f"nieuwe EnergyZero-API geeft herhaald fouten (laatst {dag})")
        dag += timedelta(days=1)
    return punten


def easyenergy(van, tot):
    url = ("https://mijn.easyenergy.com/nl/api/tariff/getlebatariffs"
           f"?startTimestamp={van:%Y-%m-%dT%H:%M:%S.000Z}&endTimestamp={tot:%Y-%m-%dT%H:%M:%S.000Z}"
           "&grouping=&includeVat=false")
    data = haal_json(url)
    return [(lees_tijd(p["Timestamp"]), float(p["TariffUsage"])) for p in data]


def stroom_energyzero(dagen):
    """fix-29: kale stroomprijs per uur (EUR/kWh excl. btw) voor de gegeven Nederlandse kalenderdagen."""
    uren = {}
    for dag in dagen:
        url = ("https://public.api.energyzero.nl/public/v1/prices"
               f"?energyType=ENERGY_TYPE_ELECTRICITY&date={dag:%d-%m-%Y}&interval=INTERVAL_HOUR")
        try:
            data = haal_json(url)
        except urllib.error.HTTPError as fout:
            if fout.code == 404:  # morgen is vóór ±13:00 nog niet bekend
                continue
            raise
        for p in data.get("base", []):
            waarde = p.get("price", {}).get("value") if isinstance(p.get("price"), dict) else p.get("price")
            prijs = float(waarde)
            if -2.0 <= prijs <= 5.0:  # negatieve prijzen komen echt voor
                t = lees_tijd(p["start"]).astimezone(timezone.utc)
                uren[t.isoformat(timespec="minutes").replace("+00:00", "Z")] = round(prijs, 5)
    return [{"start": k, "prijs": v} for k, v in sorted(uren.items())]


def schrijf_stroom(uit, vorige, nu):
    """fix-29: schrijft de stroomprijzen; mislukt het, dan de laatst gepubliceerde reeks met verouderd=true."""
    vandaag = nu.astimezone(AMS).date()
    try:
        uren = stroom_energyzero([vandaag - timedelta(days=1), vandaag, vandaag + timedelta(days=1)])
        if len(uren) < 12:
            raise ValueError(f"te weinig uren ({len(uren)})")
        resultaat = {
            "_fix": "fix-29", "bron": "EnergyZero", "bron_url": "https://www.energyzero.nl/",
            "opgehaald": nu.isoformat(timespec="seconds"),
            "eenheid": "EUR per kWh, excl. btw, kale marktprijs per uur (starttijd in UTC)",
            "uren": uren,
        }
        print(f"Stroom: {len(uren)} uren, laatste {uren[-1]['start']} = {uren[-1]['prijs']} EUR/kWh excl. btw")
    except Exception as fout:  # netwerk, formaat
        print(f"Stroom: mislukt ({type(fout).__name__}: {fout})")
        try:
            with open(vorige, encoding="utf-8") as f:
                resultaat = json.load(f)
            if not (isinstance(resultaat.get("uren"), list) and resultaat["uren"]):
                return
            resultaat["verouderd"] = True
            resultaat["laatste_poging"] = nu.isoformat(timespec="seconds")
            print("Stroom: laatst bekende reeks behouden.")
        except (OSError, ValueError, AttributeError, TypeError):
            return
    with open(uit, "w", encoding="utf-8") as f:
        json.dump(resultaat, f, ensure_ascii=False, indent=1)


HISTORIE_DAGEN = 120  # zo ver terug worden ontbrekende dagen alsnog opgehaald
DAG_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")


def dagprijs_stroom(uren):
    """fix-40: [gemiddeld, normaaluren, daluren] in EUR/kWh excl. btw; normaal = werkdagen 7-23 uur (in het weekend None)."""
    alle, normaal, dal = [], [], []
    for u in uren:
        t = lees_tijd(u["start"]).astimezone(AMS)
        alle.append(u["prijs"])
        (normaal if t.weekday() < 5 and 7 <= t.hour < 23 else dal).append(u["prijs"])
    if len(alle) < 23:  # 23 uren op de dag dat de zomertijd ingaat
        return None
    return [round(mean(alle), 5), round(mean(normaal), 5) if normaal else None, round(mean(dal), 5)]


def lees_historie(pad):
    """Bekende dagen uit een eerder bestand; onbruikbare onderdelen vallen weg."""
    try:
        with open(pad, encoding="utf-8") as f:
            dagen = json.load(f)["dagen"]
        return {d: p for d, p in dagen.items() if DAG_RE.match(d) and isinstance(p, list) and len(p) == 3
                and all(isinstance(v, (int, float)) and -2 <= v <= 5 for v in (p[0], p[2]))
                and (p[1] is None or (isinstance(p[1], (int, float)) and -2 <= p[1] <= 5))}
    except (OSError, ValueError, KeyError, AttributeError, TypeError):
        return {}


def schrijf_historie(uit, basis, vorige, nu, terug=HISTORIE_DAGEN):
    """fix-40: schrijft de stroomprijs per dag. Wat niet lukt blijft weg; de volgende keer wordt het opnieuw geprobeerd."""
    dagen = {**(lees_historie(vorige) if vorige else {}), **lees_historie(basis)}
    vandaag = nu.astimezone(AMS).date()
    nieuw = fouten = 0
    for i in range(terug, -1, -1):
        dag = vandaag - timedelta(days=i)
        if dag.isoformat() in dagen:
            continue
        try:
            p = dagprijs_stroom(stroom_energyzero([dag]))
            if p:
                dagen[dag.isoformat()] = p
                nieuw += 1
        except Exception as fout:  # netwerk, formaat
            fouten += 1
            print(f"Stroomhistorie {dag}: mislukt ({type(fout).__name__})")
            if fouten >= 5:
                break
    if not dagen:
        return
    with open(uit, "w", encoding="utf-8") as f:
        json.dump({"_fix": "fix-40", "bron": "EnergyZero",
                   "eenheid": "EUR per kWh, excl. btw, kale marktprijs: [gemiddeld, normaaluren (werkdagen 7-23 uur), daluren]",
                   "dagen": dict(sorted(dagen.items()))}, f, separators=(",", ":"))
    print(f"Stroomhistorie: {len(dagen)} dagen, {nieuw} nieuw, laatste {max(dagen)}")


def optie(naam):
    return sys.argv[sys.argv.index(naam) + 1] if naam in sys.argv[:-1] else None


BRONNEN = [
    ("EnergyZero", "https://www.energyzero.nl/", energyzero),
    ("easyEnergy", "https://www.easyenergy.com/", easyenergy),
]


def main():
    if len(sys.argv) < 2:
        print("Gebruik: haal_dagprijzen.py <uitvoerbestand> [dagen]", file=sys.stderr)
        return 0
    uit = sys.argv[1]
    dagen = int(sys.argv[2]) if len(sys.argv) > 2 and sys.argv[2].isdigit() else 60
    nu = datetime.now(timezone.utc)
    van = (nu - timedelta(days=dagen)).replace(hour=0, minute=0, second=0, microsecond=0)
    tot = (nu + timedelta(days=2)).replace(hour=0, minute=0, second=0, microsecond=0)

    if "--vergelijk" in sys.argv:  # controle: toon wat elke bron geeft, schrijft niets
        try:  # fix-29
            v = stroom_energyzero([nu.astimezone(AMS).date()])
            print("Stroom EnergyZero", ", ".join(f"{u['start'][11:16]}={u['prijs']:.3f}" for u in v[:8]), f"... ({len(v)} uren)")
        except Exception as fout:
            print(f"Stroom EnergyZero: mislukt ({type(fout).__name__}: {fout})")
        for naam, _, haal in BRONNEN:
            try:
                reeks = per_gasdag(haal(van, tot))
                print(naam, ", ".join(f"{d['datum'][5:]}={d['prijs']:.3f}" for d in reeks[-8:]))
            except Exception as fout:
                print(f"{naam}: mislukt ({type(fout).__name__}: {fout})")
        return 0

    if optie("--stroom"):  # fix-29
        schrijf_stroom(optie("--stroom"), optie("--stroom-vorige") or "", nu)
    if optie("--historie"):  # fix-40
        schrijf_historie(optie("--historie"), optie("--historie-basis") or "", optie("--historie-vorige") or "", nu)

    for naam, site, haal in BRONNEN:
        try:
            reeks = per_gasdag(haal(van, tot))
        except Exception as fout:  # netwerk, formaat: probeer de volgende bron
            print(f"{naam}: mislukt ({type(fout).__name__}: {fout})")
            continue
        if len(reeks) < 3:
            print(f"{naam}: te weinig bruikbare dagen ({len(reeks)})")
            continue
        resultaat = {
            "_fix": "fix-28",
            "bron": naam,
            "bron_url": site,
            "opgehaald": nu.isoformat(timespec="seconds"),
            "eenheid": "EUR per m3, excl. btw, kale marktprijs per gasdag (06:00-06:00)",
            "dagen": reeks,
        }
        with open(uit, "w", encoding="utf-8") as f:
            json.dump(resultaat, f, ensure_ascii=False, indent=1)
        laatste = reeks[-1]
        print(f"{naam}: {len(reeks)} gasdagen, laatste {laatste['datum']} = {laatste['prijs']} EUR/m3 excl. btw")
        return 0
    # fix-28: terugval op de laatst gepubliceerde reeks, met een vlag zodat de app het kan melden.
    vorige = optie("--vorige")
    if vorige:
        try:
            with open(vorige, encoding="utf-8") as f:
                oud = json.load(f)
            if isinstance(oud.get("dagen"), list) and oud["dagen"]:
                oud["verouderd"] = True
                oud["laatste_poging"] = nu.isoformat(timespec="seconds")
                with open(uit, "w", encoding="utf-8") as f:
                    json.dump(oud, f, ensure_ascii=False, indent=1)
                print(f"Geen nieuwe dagprijzen; laatst bekende reeks behouden (tot {oud['dagen'][-1].get('datum')}).")
                return 0
        except (OSError, ValueError, AttributeError) as fout:
            print(f"Vorige reeks onbruikbaar ({type(fout).__name__}: {fout})")
    print("Geen dagprijzen opgehaald; de app toont 'niet beschikbaar'.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
