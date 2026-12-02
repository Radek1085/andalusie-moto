#!/usr/bin/env python3
"""Stáhne z OpenStreetMap (Overpass API) benzinky a obchody s potravinami
podél trasy a uloží je do data/osm.json. Spouští ho workflow osm-data.yml."""
import json, math, sys, time, urllib.parse, urllib.request
import socket

# GitHub runner občas nemá funkční IPv6 (Errno 101) -> používat jen IPv4
_gai = socket.getaddrinfo
socket.getaddrinfo = lambda host, port, family=0, *a, **k: _gai(host, port, socket.AF_INET, *a, **k)

ROUTE = 'data/route.json'
OUT = 'data/osm.json'
FUEL_M = 2000   # benzinky do 2 km od trasy
SHOP_M = 1000   # obchody do 1 km od trasy
STAY_M = 2000   # ubytování do 2 km od trasy
ENDPOINTS = ['https://overpass-api.de/api/interpreter',
             'https://overpass.kumi.systems/api/interpreter',
             'https://overpass.private.coffee/api/interpreter']
ROUNDS = 3  # celé kolo přes všechny servery se opakuje až 3x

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
  nwr["tourism"~"^(hotel|motel|hostel|guest_house|apartment|chalet|camp_site)$"](around:{STAY_M},{poly});
);
out center tags;"""

data = None
for rnd in range(ROUNDS):
    for url in ENDPOINTS:
        try:
            req = urllib.request.Request(url, data=urllib.parse.urlencode({'data': query}).encode(),
                                         headers={'User-Agent': 'andalusie-moto/1.0 (github.com/Radek1085/andalusie-moto)'})
            with urllib.request.urlopen(req, timeout=300) as r:
                data = json.load(r)
            if not data.get('elements'):
                raise ValueError('prázdná odpověď ' + str(data.get('remark', ''))[:200])
            print(f'OK: {url}', file=sys.stderr)
            break
        except Exception as e:
            data = None
            print(f'{url} kolo {rnd + 1}: {e}', file=sys.stderr)
            time.sleep(15)
    if data:
        break
    time.sleep(60 * (rnd + 1))
if not data:
    sys.exit('Overpass API nedostupné')

items, seen = [], set()
for el in data.get('elements', []):
    tags = el.get('tags', {})
    lat = el.get('lat') or el.get('center', {}).get('lat')
    lon = el.get('lon') or el.get('center', {}).get('lon')
    if lat is None:
        continue
    kind = 'fuel' if tags.get('amenity') == 'fuel' else 'stay' if tags.get('tourism') else 'shop'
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
        's': tags.get('shop') or tags.get('tourism', ''),
        'h': tags.get('opening_hours', ''),
        'km': round(route[bi][2], 1),
        'off': round(bd / 1000, 2),
    })
    if kind == 'stay':
        items[-1].update({k: v for k, v in {
            'st': tags.get('stars', ''),
            'w': tags.get('website') or tags.get('contact:website', ''),
            'ph': tags.get('phone') or tags.get('contact:phone', ''),
            'c': tags.get('addr:city', ''),
        }.items() if v})

items.sort(key=lambda x: (x['km'], x['t']))
json.dump({'generated': time.strftime('%Y-%m-%d'), 'source': 'OpenStreetMap (ODbL)', 'items': items},
          open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print(f"benzinky: {sum(i['t'] == 'fuel' for i in items)}, obchody: {sum(i['t'] == 'shop' for i in items)}, ubytování: {sum(i['t'] == 'stay' for i in items)}")
