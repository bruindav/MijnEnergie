#!/usr/bin/env python3
# fix-1: opgeschoonde versie van het script uit de overdracht (geen vaste paden, geen EAN in de code).
"""Zet een verbruiksoverzicht van de leverancier (oud formaat, uurwaarden, kolom "Verbruik (EUR)")
om naar een JSON-bestand met totalen per dag.

Gebruik:
    python3 1_oud_overzicht_per_dag.py Verbruiksoverzicht.xlsx --uit dagen_oud.json [--blad NAAM]

Kolommen (zoals in het oude overzicht, gegevens vanaf rij 9):
    A = tijdstip "JJJJ-MM-DD UU:..", D = m3, E = kosten in EUR.
Dag = 07:00-23:00, nacht = 23:00-07:00 (zie docs/rekenregels.md).
"""
import argparse
import collections
import json
import sys

import openpyxl

from gemeenschappelijk import tel_uur_op


def lees(pad, blad=None):
    wb = openpyxl.load_workbook(pad, read_only=True, data_only=True)
    ws = wb[blad] if blad else wb.worksheets[0]
    dagen = collections.OrderedDict()
    for r in ws.iter_rows(min_row=9, values_only=True):
        if not r or not isinstance(r[0], str) or not r[0].startswith('20'):
            continue
        dag, uur = r[0][:10], int(r[0][11:13])
        tel_uur_op(dagen, dag, uur, float(r[3] or 0), float(r[4] or 0))
    return dagen


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument('invoer', help='het .xlsx-bestand van de leverancier')
    p.add_argument('--uit', default='dagen_oud.json', help='uitvoerbestand (JSON)')
    p.add_argument('--blad', help='naam van het werkblad (standaard: het eerste)')
    a = p.parse_args()
    dagen = lees(a.invoer, a.blad)
    if not dagen:
        sys.exit('Geen uurwaarden gevonden. Klopt het formaat (gegevens vanaf rij 9)?')
    with open(a.uit, 'w', encoding='utf-8') as f:
        json.dump(dagen, f)
    uren = collections.Counter(v['uren'] for v in dagen.values())
    print(f'{len(dagen)} dagen ({next(iter(dagen))} t/m {next(reversed(dagen))}); uren per dag: {dict(uren)} -> {a.uit}')


if __name__ == '__main__':
    main()
