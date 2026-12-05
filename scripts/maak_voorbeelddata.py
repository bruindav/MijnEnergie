#!/usr/bin/env python3
# fix-1: maakt de voorbeelddata voor de app. Het VERBRUIK IS VERZONNEN (eenvoudig stookmodel);
# alleen de temperaturen zijn echt (KNMI). Zo staat er geen persoonlijke data in de publieke repo.
"""Gebruik:
    python3 maak_voorbeelddata.py --knmi knmi_debilt.txt --uit ../app/voorbeelddata/voorbeeld_gas_per_dag.csv
"""
import argparse
import csv
import datetime as dt
import math
import random

from gemeenschappelijk import graaddagen
import importlib

knmi = importlib.import_module('3_samenvoegen_met_knmi')


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument('--knmi', nargs='+', required=True)
    p.add_argument('--uit', required=True)
    p.add_argument('--zaad', type=int, default=42)
    a = p.parse_args()
    rnd = random.Random(a.zaad)
    temp = knmi.lees_knmi(a.knmi)
    with open(a.uit, 'w', newline='', encoding='utf-8') as f:
        f.write('# fix-1: VOORBEELDDATA. Verbruik en kosten zijn verzonnen; temperaturen: KNMI De Bilt (station 260).\n')
        w = csv.DictWriter(f, fieldnames=knmi.KOLOMMEN)
        w.writeheader()
        for d in sorted(temp):
            datum = dt.date.fromisoformat(d)
            if datum.month == 4 and datum.day == 2 and datum.year == 2026:
                continue  # één ontbrekende dag, om de melding te laten zien
            g, n, x = temp[d]
            gd = graaddagen(g)
            m3 = max(0.2, 0.55 + 0.34 * gd * rnd.uniform(0.85, 1.15) + rnd.gauss(0, 0.15))
            nacht = m3 * rnd.uniform(0.12, 0.2)
            prijs = 0.45 + 0.25 * math.cos((datum.toordinal() % 365) / 365 * 2 * math.pi)  # verzonnen marktprijs
            iso_jaar, iso_week, _ = datum.isocalendar()
            w.writerow({
                'datum': d, 'jaar': datum.year, 'maand': datum.month, 'week': f'{iso_jaar}-W{iso_week:02d}',
                'm3': round(m3, 3), 'm3_dag': round(m3 - nacht, 3), 'm3_nacht': round(nacht, 3),
                'euro': round(m3 * prijs, 2), 'temp_gem': g, 'temp_min': n, 'temp_max': x,
                'graaddagen': round(gd, 1), 'geschat_uren': 0,
            })


if __name__ == '__main__':
    main()
