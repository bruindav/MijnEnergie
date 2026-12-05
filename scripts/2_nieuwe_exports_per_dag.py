#!/usr/bin/env python3
# fix-1: opgeschoonde versie van het script uit de overdracht (geen vaste paden).
"""Zet een of meer nieuwe exports van de leverancier (uurwaarden, kolom "Marktprijskosten")
om naar een JSON-bestand met totalen per dag, inclusief het aantal geschatte uren.

Gebruik:
    python3 2_nieuwe_exports_per_dag.py export_01-04-2026.xlsx export_01-07-2026.xlsx --uit dagen_nieuw.json

Kolommen (eerste rij is de kop):
    A = tijdstip "DD-MM-JJJJ UU:..", B = m3, C = marktprijskosten in EUR, L = geschat ("Nee" = gemeten).
Getallen mogen een decimale komma hebben.
"""
import argparse
import collections
import json
import sys

import openpyxl

from gemeenschappelijk import tel_uur_op


def getal(s):
    return float(str(s).replace(',', '.')) if s not in (None, '') else 0.0


def lees(paden):
    dagen = collections.OrderedDict()
    for pad in paden:
        ws = openpyxl.load_workbook(pad, read_only=True, data_only=True).active
        for r in list(ws.iter_rows(values_only=True))[1:]:
            if not r or not r[0]:
                continue
            dd, mm, jj = str(r[0])[:10].split('-')
            dag, uur = f'{jj}-{mm}-{dd}', int(str(r[0])[11:13])
            geschat = len(r) > 11 and r[11] not in (None, 'Nee')
            tel_uur_op(dagen, dag, uur, getal(r[1]), getal(r[2]), geschat)
    return collections.OrderedDict(sorted(dagen.items()))


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument('invoer', nargs='+', help='een of meer .xlsx-exports')
    p.add_argument('--uit', default='dagen_nieuw.json', help='uitvoerbestand (JSON)')
    a = p.parse_args()
    dagen = lees(a.invoer)
    if not dagen:
        sys.exit('Geen uurwaarden gevonden.')
    nullen = [d for d, v in dagen.items() if v['m3'] == 0]
    with open(a.uit, 'w', encoding='utf-8') as f:
        json.dump(dagen, f)
    print(f'{len(dagen)} dagen ({next(iter(dagen))} t/m {next(reversed(dagen))}) -> {a.uit}')
    if nullen:
        print(f'Let op: {len(nullen)} dagen met 0 m3 (mogelijk ontbrekende data): {nullen[:5]}')


if __name__ == '__main__':
    main()
