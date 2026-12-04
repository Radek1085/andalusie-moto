#!/usr/bin/env python3
"""Stáhne aktuální ceny paliv z otevřených dat španělského ministerstva
(Geoportal de Gasolineras, MITECO) pro provincie na trase, přiřadí stanice
k trase a uloží je do data/fuel.json. Spouští ho workflow fuel-prices.yml."""
import json, math, socket, sys, time, unicodedata, urllib.request

ROUTE = 'data/route.json'
OUT = 'data/fuel.json'
MAX_OFF_M = 2000  # stanice do 2 km od trasy
# nová adresa služby a původní jako záloha
BASES = ['https://energia.serviciosmin.gob.es/ServiciosRESTCarburantes/PreciosCarburantes/EstacionesTerrestres/',
         'https://sedeaplicaciones.minetur.gob.es/ServiciosRESTCarburantes/PreciosCarburantes/EstacionesTerrestres/']
PROVINCES = {'11': 'Cádiz', '18': 'Granada', '29': 'Málaga'}
BBOX = (35.9, -6.4, 37.4, -3.2)  # lat_min, lon_min, lat_max, lon_max (záloha při stahování celé země)

# GitHub runner občas nemá funkční IPv6 -> jen IPv4
_gai = socket.getaddrinfo
socket.getaddrinfo = lambda host, port, family=0, *a, **k: _gai(host, port, socket.AF_INET, *a, **k)


def norm(s):
    return unicodedata.normalize('NFKD', s).encode('ascii', 'ignore').decode().lower().strip()


def get(url):
    last = None
    for attempt in range(2):
        try:
            req = urllib.request.Request(url, headers={
                'Accept': 'application/json',
                'Accept-Language': 'es-ES,es;q=0.9',
                'User-Agent': 'Mozilla/5.0 (andalusie-moto; github.com/Radek1085/andalusie-moto)'})
            with urllib.request.urlopen(req, timeout=180) as r:
                return json.loads(r.read().decode('utf-8-sig'))
        except Exception as e:
            last = e
            print(f'{url} pokus {attempt + 1}: {e}', file=sys.stderr)
            time.sleep(20)
    raise RuntimeError(f'nedostupné: {url}: {last}')


def station_list(payload):
    for k, v in payload.items():
        if isinstance(v, list) and 'lista' in norm(k):
            return v
    raise ValueError('v odpovědi chybí seznam stanic, klíče: ' + ', '.join(payload))


def field(item, *starts, exclude=()):
    for k, v in item.items():
        nk = norm(k)
        if any(nk.startswith(s) for s in starts) and not any(x in nk for x in exclude):
            return v
    return ''


def num(s):
    s = str(s).strip().replace(',', '.')
    try:
        return float(s)
    except ValueError:
        return None


def nice_name(s):
    s = s.strip()
    return s if len(s) <= 4 else s.title()  # BP, AVIA, GALP zůstanou velkými písmeny


route = json.load(open(ROUTE))  # [lat, lon, km, ele]


def dist_m(a, b, c, d):
    x = math.radians(d - b) * math.cos(math.radians((a + c) / 2))
    y = math.radians(c - a)
    return math.hypot(x, y) * 6371000


# --- stažení: postupně servery, u každého provincie, pak celá země ---
def download(base):
    items, fecha = [], ''
    try:
        for pid, name in PROVINCES.items():
            payload = get(base + 'FiltroProvincia/' + pid)
            lst = station_list(payload)
            fecha = fecha or str(payload.get('Fecha', ''))
            print(f'{name}: {len(lst)} stanic', file=sys.stderr)
            items += lst
    except Exception as e:
        print(f'Filtr podle provincie selhal ({e}), stahuji celou zemi', file=sys.stderr)
        payload = get(base)
        items = station_list(payload)
        fecha = str(payload.get('Fecha', ''))
    return items, fecha


items, fecha = [], ''
for base in BASES:
    try:
        items, fecha = download(base)
        print(f'OK: {base}', file=sys.stderr)
        break
    except Exception as e:
        print(f'Server nedostupný: {base}: {e}', file=sys.stderr)

if not items:
    # výpadek zdroje není chyba repozitáře: ponechat poslední ceny, nehlásit selhání e-mailem
    print('::warning::Server ministerstva je nedostupný, ponechávám poslední stažené ceny.')
    sys.exit(0)
print('klíče první stanice:', ', '.join(items[0].keys()), file=sys.stderr)

# --- přiřazení k trase ---
out = []
for it in items:
    # „R“ = prodej jen pro členy (družstva, firemní stanice) -> pro nás nepoužitelné
    if norm(str(field(it, 'tipo venta'))) == 'r':
        continue
    lat = num(field(it, 'latitud'))
    lon = num(field(it, 'longitud'))
    if lat is None or lon is None:
        continue
    if not (BBOX[0] <= lat <= BBOX[2] and BBOX[1] <= lon <= BBOX[3]):
        continue
    bi, bd = 0, 1e12
    for i, p in enumerate(route):
        d = dist_m(lat, lon, p[0], p[1])
        if d < bd - 1:
            bi, bd = i, d
    if bd > MAX_OFF_M:
        continue
    p95 = num(field(it, 'precio gasolina 95 e5', exclude=('premium',)))
    p98 = num(field(it, 'precio gasolina 98 e5'))
    pd = num(field(it, 'precio gasoleo a'))
    out.append({
        'id': str(field(it, 'ideess')),
        'n': nice_name(str(field(it, 'rotulo'))),
        'a': ', '.join(x for x in [str(field(it, 'direccion')).strip().title(), str(field(it, 'localidad')).strip().title()] if x),
        'h': str(field(it, 'horario')).strip(),
        'lat': round(lat, 5), 'lon': round(lon, 5),
        'km': round(route[bi][2], 1), 'off': round(bd / 1000, 2),
        'p95': p95, 'p98': p98, 'pd': pd,
    })

if len(out) < 20:
    sys.exit(f'podezřele málo stanic u trasy ({len(out)}), data neukládám')

out.sort(key=lambda x: x['km'])
json.dump({'fecha': fecha, 'source': 'MITECO – Geoportal de Gasolineras', 'stations': out},
          open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
with95 = [s for s in out if s['p95']]
print(f'stanic u trasy: {len(out)}, s cenou 95: {len(with95)}, data k: {fecha}')
if with95:
    print(f"95 E5: min {min(s['p95'] for s in with95):.3f}, max {max(s['p95'] for s in with95):.3f}")
