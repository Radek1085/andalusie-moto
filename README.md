# Andalusie na motorce

Webová aplikace (PWA) k okruhu po Andalusii na motorce: Málaga → Ronda → Vejer → Tarifa → Gibraltar → Ronda → Granada → Alpujarra → pobřeží → Málaga (asi 945 km).

Po zveřejnění běží na adrese **https://radek1085.github.io/andalusie-moto/**

## Co umí

- Mapa se skutečným podkladem: turistická mapa s reliéfem (OpenTopoMap), silniční mapa (OpenStreetMap) a satelitní snímky (Esri). Přepínají se tlačítkem vrstev vpravo nahoře.
- Trasa rozdělená na 5 navržených denních etap a výškový profil. Klepnutím na trasu nebo na profil uvidíš kilometr, výšku a zajímavosti v okolí.
- **Benzinky a potraviny u trasy** (zaškrtávací políčka v mapě): data z OpenStreetMap, benzinky do 2 km a obchody do 1 km od trasy, s otevírací dobou, pokud je v OSM uvedená. Při zapnuté GPS i v detailu bodu se ukáže další benzinka na trase.
- 30 zajímavostí s popisem, tipem a odkazy: Wikipedie, andalucia.org, Wikivoyage, oficiální vstupenky, Mapy.com, Google Maps, Street View.
- **Moje poloha (GPS):** tvoje pozice na mapě, kilometr na trase, vzdálenost od trasy, kilometry do konce etapy a do cíle, nejbližší další zajímavost a rychlost. Když je GPS zapnutá, displej nezhasne.

## Instalace do Androidu

1. V telefonu otevři adresu výše v **Chromu**.
2. Menu ⋮ → **Instalovat aplikaci** (nebo „Přidat na plochu“).
3. Při prvním klepnutí na „Moje poloha“ povol přístup k poloze.

## Omezení

- GPS běží jen při otevřené aplikaci se svítícím displejem, na pozadí se poloha neaktualizuje. Na navigaci používej Mapy.com s offline mapou.
- Bez signálu se otevře aplikace, trasa i zajímavosti, ale mapové dlaždice se nenačtou.
- Popisy jsou orientační. Otevírací doby, vstupenky a hraniční režim v Gibraltaru si ověř.

## Soubory

- `index.html`, `style.css`, `app.js`: aplikace
- `data/route.json`: trasa (souřadnice, km, výška), `data/pois.json`: zajímavosti
- `data/andalusie-trasa.gpx`: původní trasa z Mapy.com; `data/andalusie-trasa-a-zajimavosti.gpx`: trasa a body pro import do navigace
- `sw.js`, `manifest.webmanifest`, `icons/`: instalace a offline režim
- `vendor/leaflet/`: knihovna Leaflet 1.9.4 (BSD-2)
- `.github/workflows/pages.yml`: automatické nasazení na GitHub Pages po každé změně ve větvi `main`
- `.github/workflows/osm-data.yml` a `tools/fetch_osm.py`: stažení benzinek a obchodů z OpenStreetMap do `data/osm.json`; spouští se ručně (Actions → Run workflow) a jednou měsíčně
