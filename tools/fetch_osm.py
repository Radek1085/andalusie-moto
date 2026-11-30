#!/usr/bin/env python3
"""Stáhne z OpenStreetMap (Overpass API) benzinky a obchody s potravinami
podél trasy a uloží je do data/osm.json. Spouští ho workflow osm-data.yml."""
import json, math, sys, time, urllib.parse, urllib.request

ROUTE = 'data/route.json'
OUT = 'data/osm.json'
FUEL_M = 2000   # benzinky do 2 km od trasy
SHOP_M = 1000   # obchody do 1 km od trasy
ENDPOINTS = ['https://overpass-api.de/api/interpreter',
             'https://overpass.private.coffee/api/interpreter']

route = json.load(open(ROUTE))  # [lat, lon, km, ele]

def dist_m(a, b, c, d):
    x = math.radians(d - b) * math.cos(math.radians((a + c) / 2))
    y = math.radians(c - a)
    return math.hypot(x, y) * 6371000

# řídká lomená čára pro dotaz (bod zhruba každý 1 km)
line, last = [], None
for p in route:
    if last is None or p[2] - last >= 1.0:
        line.append(p); last = p[2]
line.append(route[-1])
poly = ','.join(f'{p[0]:.5f},{p[1]:.5f}' for p in line)

query = f"""[out:json][timeout:240];
(
  nwr["amenity"="fuel"](around:{FUEL_M},{poly});
  nwr["shop"~"^(supermarket|convenience|grocery|greengrocer|bakery)$"](around:{SHOP_M},{poly});
);
out center tags;"""

data = None
for url in ENDPOINTS:
    for attempt in range(3):
        try:
            req = urllib.request.Request(url, data=urllib.parse.urlencode({'data': query}).encode(),
                                         headers={'User-Agent': 'andalusie-moto/1.0 (github.com/Radek1085/andalusie-moto)'})
            with urllib.request.urlopen(req, timeout=300) as r:
                data = json.load(r)
            break
        except Exception as e:
            print(f'{url} pokus {attempt + 1}: {e}', file=sys.stderr)
            time.sleep(20)
    if data:
        break
if not data:
    sys.exit('Overpass API nedostupné')

items, seen = [], set()
for el in data.get('elements', []):
    tags = el.get('tags', {})
    lat = el.get('lat') or el.get('center', {}).get('lat')
    lon = el.get('lon') or el.get('center', {}).get('lon')
    if lat is None:
        continue
    kind = 'fuel' if tags.get('amenity') == 'fuel' else 'shop'
    key = (kind, round(lat, 4), round(lon, 4))
    if key in seen:
        continue
    seen.add(key)
    # nejbližší bod trasy (preferuje první průjezd)
    bi, bd = 0, 1e12
    for i, p in enumerate(route):
        d = dist_m(lat, lon, p[0], p[1])
        if d < bd - 1:
            bi, bd = i, d
    items.append({
        't': kind,
        'lat': round(lat, 5), 'lon': round(lon, 5),
        'n': tags.get('name') or tags.get('brand') or '',
        'b': tags.get('brand', ''),
        's': tags.get('shop', ''),
        'h': tags.get('opening_hours', ''),
        'km': round(route[bi][2], 1),
        'off': round(bd / 1000, 2),
    })

items.sort(key=lambda x: (x['km'], x['t']))
json.dump({'generated': time.strftime('%Y-%m-%d'), 'source': 'OpenStreetMap (ODbL)', 'items': items},
          open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print(f"benzinky: {sum(i['t'] == 'fuel' for i in items)}, obchody: {sum(i['t'] == 'shop' for i in items)}")
