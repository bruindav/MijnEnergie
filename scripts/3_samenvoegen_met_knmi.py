#!/usr/bin/env python3
# fix-1: opgeschoonde versie van het script uit de overdracht (geen vaste paden, overgang instelbaar).
"""Voegt de dagtotalen (oud en/of nieuw formaat) samen met KNMI-daggegevens tot het
CSV-bestand dat de MijnEnergie-app inleest.

Gebruik:
    python3 3_samenvoegen_met_knmi.py --oud dagen_oud.json --nieuw dagen_nieuw.json \
        --nieuw-vanaf 2026-04-03 --knmi knmi_*.txt --uit gasverbruik_per_dag.csv

KNMI-bestand: per regel "JJJJMMDD TG TN TX" in tienden graad Celsius
(daggegevens.knmi.nl, bijvoorbeeld station 260 De Bilt; kies variabelen TG, TN, TX).
Dagen uit --nieuw vóór --nieuw-vanaf worden genegeerd (die komen uit --oud).
"""
import argparse
import csv
import datetime as dt
import json
import sys

from gemeenschappelijk import graaddagen

KOLOMMEN = ['datum', 'jaar', 'maand', 'week', 'm3', 'm3_dag', 'm3_nacht', 'euro',
            'temp_gem', 'temp_min', 'temp_max', 'graaddagen', 'geschat_uren']


def lees_knmi(paden):
    t = {}
    for pad in paden:
        with open(pad, encoding='utf-8') as f:
            for regel in f:
                delen = regel.replace(',', ' ').split()
                if len(delen) < 4 or not delen[0].isdigit():
                    continue  # kopregels en commentaar van KNMI overslaan
                d, tg, tn, tx = delen[:4]
                try:
                    t[f'{d[:4]}-{d[4:6]}-{d[6:8]}'] = (int(tg) / 10, int(tn) / 10, int(tx) / 10)
                except ValueError:
                    continue  # lege waarde
    return t


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument('--oud', help='JSON uit 1_oud_overzicht_per_dag.py')
    p.add_argument('--nieuw', help='JSON uit 2_nieuwe_exports_per_dag.py')
    p.add_argument('--nieuw-vanaf', help='eerste dag (JJJJ-MM-DD) waarvoor de nieuwe export geldt')
    p.add_argument('--knmi', nargs='*', default=[], help='KNMI-bestanden met TG/TN/TX')
    p.add_argument('--uit', default='gasverbruik_per_dag.csv')
    a = p.parse_args()
    if not (a.oud or a.nieuw):
        sys.exit('Geef --oud en/of --nieuw op.')

    samen = {}
    if a.oud:
        with open(a.oud, encoding='utf-8') as f:
            samen.update(json.load(f))
    if a.nieuw:
        with open(a.nieuw, encoding='utf-8') as f:
            for d, v in json.load(f).items():
                if not a.nieuw_vanaf or d >= a.nieuw_vanaf:
                    samen[d] = v
    temp = lees_knmi(a.knmi)

    zonder_temp = []
    with open(a.uit, 'w', newline='', encoding='utf-8') as f:
        w = csv.DictWriter(f, fieldnames=KOLOMMEN)
        w.writeheader()
        for d in sorted(samen):
            v = samen[d]
            datum = dt.date.fromisoformat(d)
            iso_jaar, iso_week, _ = datum.isocalendar()
            g, n, x = temp.get(d, (None, None, None))
            if g is None:
                zonder_temp.append(d)
            w.writerow({
                'datum': d, 'jaar': datum.year, 'maand': datum.month, 'week': f'{iso_jaar}-W{iso_week:02d}',
                'm3': round(v['m3'], 3), 'm3_dag': round(v['dag'], 3), 'm3_nacht': round(v['nacht'], 3),
                'euro': round(v['euro'], 2),
                'temp_gem': g, 'temp_min': n, 'temp_max': x,
                'graaddagen': round(graaddagen(g), 1) if g is not None else '',
                'geschat_uren': v.get('geschat_uren', 0),
            })
    print(f'{len(samen)} dagen -> {a.uit}')
    if zonder_temp:
        print(f'Let op: {len(zonder_temp)} dagen zonder KNMI-temperatuur, bv. {zonder_temp[:3]}')


if __name__ == '__main__':
    main()
