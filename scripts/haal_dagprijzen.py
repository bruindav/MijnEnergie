#!/usr/bin/env python3
# fix-9: haalt de gasprijs per gasdag (06:00-06:00) van de afgelopen weken op, voor het tabblad Gasprijs.
# Draait in de Pages-workflow (dagelijks en bij elke publicatie) en schrijft een klein JSON-bestand
# naast de app, zodat de browser niets van een andere site hoeft op te halen (strenge CSP).
# Bronnen (publiek, zonder sleutel): EnergyZero, met easyEnergy als reserve.
# Faalt nooit hard: zonder bruikbare prijzen wordt er niets geschreven en toont de app "niet beschikbaar".
#
# Gebruik: python3 scripts/haal_dagprijzen.py <uitvoerbestand> [dagen]
import json
import sys
import urllib.request
from datetime import datetime, timedelta, timezone
from statistics import mean
from zoneinfo import ZoneInfo

AMS = ZoneInfo("Europe/Amsterdam")
MIN_PRIJS, MAX_PRIJS = 0.02, 5.0  # €/m³ excl. btw; daarbuiten is het vrijwel zeker een fout
TIMEOUT = 20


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


def energyzero(van, tot, usage=3):
    url = ("https://api.energyzero.nl/v1/energyprices"
           f"?fromDate={van:%Y-%m-%dT%H:%M:%S.000Z}&tillDate={tot:%Y-%m-%dT%H:%M:%S.000Z}"
           f"&interval=4&usageType={usage}&inclBtw=false")
    data = haal_json(url)
    return [(lees_tijd(p["readingDate"]), float(p["price"])) for p in data.get("Prices", [])]


def easyenergy(van, tot):
    url = ("https://mijn.easyenergy.com/nl/api/tariff/getlebatariffs"
           f"?startTimestamp={van:%Y-%m-%dT%H:%M:%S.000Z}&endTimestamp={tot:%Y-%m-%dT%H:%M:%S.000Z}"
           "&grouping=&includeVat=false")
    data = haal_json(url)
    return [(lees_tijd(p["Timestamp"]), float(p["TariffUsage"])) for p in data]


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
        for naam, _, haal in BRONNEN:
            try:
                reeks = per_gasdag(haal(van, tot))
                print(naam, ", ".join(f"{d['datum'][5:]}={d['prijs']:.3f}" for d in reeks[-8:]))
            except Exception as fout:
                print(f"{naam}: mislukt ({type(fout).__name__}: {fout})")
        for u in (1, 2, 3, 4):
            try:
                ruw = energyzero(van, tot, u)
                print(f"EnergyZero usageType={u}: {len(ruw)} punten, laatste:", [(t.isoformat(), p) for t, p in ruw[-3:]])
            except Exception as fout:
                print(f"EnergyZero usageType={u}: mislukt ({fout})")
        return 0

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
            "_fix": "fix-9",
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
    print("Geen dagprijzen opgehaald; de app toont 'niet beschikbaar'.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
