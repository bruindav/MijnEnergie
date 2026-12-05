# fix-1: gedeelde rekenregels voor de importscripts (zie docs/rekenregels.md).
DAG_START, DAG_EINDE = 7, 23  # dag = 07:00-23:00, nacht = 23:00-07:00


def tel_uur_op(dagen, dag, uur, m3, euro, geschat=False):
    """Telt één uurwaarde op bij de totalen van die dag."""
    x = dagen.setdefault(dag, {'m3': 0.0, 'euro': 0.0, 'dag': 0.0, 'nacht': 0.0, 'uren': 0, 'geschat_uren': 0})
    x['m3'] += m3
    x['euro'] += euro
    x['uren'] += 1
    x['dag' if DAG_START <= uur < DAG_EINDE else 'nacht'] += m3
    if geschat:
        x['geschat_uren'] += 1


def graaddagen(temp_gem, stookgrens=18.0):
    """Graaddagen = max(0, 18 - daggemiddelde temperatuur)."""
    return max(0.0, stookgrens - temp_gem)
