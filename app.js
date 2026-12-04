'use strict';
(async () => {
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (n, d = 0) => n.toLocaleString('cs', { minimumFractionDigits: d, maximumFractionDigits: d });
  let lastPos = null; // poslední GPS poloha [lat, lon], když je GPS zapnutá
  const navUrls = (lat, lon) => ({
    mapy: `https://mapy.com/fnc/v1/route?mapset=traffic&end=${lon},${lat}${lastPos ? `&start=${lastPos[1]},${lastPos[0]}` : ''}&routeType=car_fast&navigate=true`,
    google: `https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}&travelmode=driving&dir_action=navigate`
  });
  const navHTML = (lat, lon, cls = 'nav') => { const u = navUrls(lat, lon); return `<div class="${cls}"><span>Navigovat:</span><a class="navbtn" href="${u.mapy}" target="_blank" rel="noopener">Mapy.com</a><a class="navbtn" href="${u.google}" target="_blank" rel="noopener">Google</a></div>`; };
  // otevírací doba po česku: španělské zkratky z MITECO (L-D) i formát OpenStreetMap (Mo-Su)
  const DAYS = { L: 'Po', M: 'Út', X: 'St', J: 'Čt', V: 'Pá', S: 'So', D: 'Ne', Mo: 'Po', Tu: 'Út', We: 'St', Th: 'Čt', Fr: 'Pá', Sa: 'So', Su: 'Ne', PH: 'svátky' };
  const hoursCz = h => String(h).trim()
    .replace(/^24\/7$/, 'nonstop')
    .replace(/\b24H\b/gi, 'nonstop')
    .replace(/\b00:00-23:59\b/g, 'nonstop')
    .replace(/\b(Mo|Tu|We|Th|Fr|Sa|Su|PH|[LMXJVSD])\b/g, d => DAYS[d])
    .replace(/\boff\b/g, 'zavřeno')
    .replace(/;\s*/g, '; ');
  // termín cesty: přílet 13. 2. (noc v Málaze), 5 etap, odlet 19. 2.
  const ARRIVE = '2027-02-13';
  const addDays = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const czDate = iso => { const d = new Date(iso + 'T12:00:00Z'); return ['ne', 'po', 'út', 'st', 'čt', 'pá', 'so'][d.getUTCDay()] + ' ' + d.getUTCDate() + '. ' + (d.getUTCMonth() + 1) + '.'; };
  // Kayak: hledání ubytování ve městě podle ID města (z kayak.com), seřazené od nejlevnějšího
  const KAYAK = { 'Málaga': 'Malaga,Andalusia,Spain-c5309', 'Ronda': 'Ronda,Andalusia,Spain-c26570', 'Vejer de la Frontera': 'Vejer-de-la-Frontera,Andalusia,Spain-c59501', 'Granada': 'Granada,Andalusia,Spain-c27138' };
  const kayakUrl = (town, cin) => `https://www.cz.kayak.com/hotels/${KAYAK[town]}/${cin}/${addDays(cin, 1)}/2adults?sort=price_a`;
  const TOWN = { 'Málaga': [36.7213, -4.4214], 'Ronda': [36.7406, -5.1661], 'Vejer de la Frontera': [36.2523, -5.9662], 'Granada': [37.1773, -3.5986] };
  const kmTxt = d => d < 1 ? fmt(Math.max(50, Math.round(d * 20) * 50)) + ' m' : fmt(d, 0) + ' km';

  const [T, POIS] = await Promise.all([
    fetch('data/route.json').then(r => r.json()),
    fetch('data/pois.json').then(r => r.json())
  ]); // T: [lat, lon, km, ele]
  const OSM = await fetch('data/osm.json').then(r => r.ok ? r.json() : null).catch(() => null);
  const PRICES = await fetch('data/fuel.json').then(r => r.ok ? r.json() : null).catch(() => null);
  // benzinky: z dat ministerstva (s cenami), jinak z OpenStreetMap
  const FUEL = PRICES && PRICES.stations.length
    ? PRICES.stations.map(x => ({ ...x, t: 'fuel', b: '', s: '' }))
    : (OSM ? OSM.items.filter(x => x.t === 'fuel') : []);
  const nextFuel = km => FUEL.find(f => f.km > km + 0.1);
  const cheapestAhead = (km, range = 50) => FUEL.filter(f => f.p95 && f.km > km + 0.1 && f.km <= km + range).sort((a, b) => a.p95 - b.p95)[0];
  const eur = v => v ? fmt(v, 3) + ' €' : '–';
  // stáří cen: datum z MITECO má tvar dd/mm/rrrr hh:mm:ss
  const priceAgeDays = (() => { const m = PRICES && /^(\d{2})\/(\d{2})\/(\d{4}) (\d{2}):(\d{2})/.exec(PRICES.fecha || ''); if (!m) return null; const t = new Date(+m[3], m[2] - 1, +m[1], +m[4], +m[5]); return (Date.now() - t) / 864e5; })();
  const ageTxt = () => priceAgeDays != null && priceAgeDays > 1 ? ` – pozor, ceny jsou staré ${fmt(Math.floor(priceAgeDays))} ${priceAgeDays < 5 ? 'dny' : 'dní'}` : '';
  const priceTxt = f => f && f.p95 ? ` · 95: <b>${eur(f.p95)}</b>` : '';
  const P95 = FUEL.map(f => f.p95).filter(Boolean).sort((a, b) => a - b);
  const q = p => P95[Math.floor((P95.length - 1) * p)];
  const fuelColor = f => !f.p95 || !P95.length ? '#0f7b3f' : f.p95 <= q(1 / 3) ? '#0f7b3f' : f.p95 <= q(2 / 3) ? '#f07c00' : '#d2462d';
  const cheapHTML = (km, cls) => { const c = cheapestAhead(km); return c ? `<${cls === 'wide' ? 'div class="wide"' : 'p class="meta"'}>Nejlevnější 95 v příštích 50 km: <b>${esc(c.n || 'bez názvu')}</b> ${eur(c.p95)} za ${kmTxt(c.km - km)}${cls === 'wide' ? navHTML(c.lat, c.lon, 'nav onbar') : ''}</${cls === 'wide' ? 'div' : 'p'}>` : ''; };

  const STAGES = [
    { a: 0, b: 115, n: 'Den 1', t: 'Málaga → Ronda', c: '#e2a21b', stay: 'Ronda', stayIn: 'v Rondě' },
    { a: 115, b: 280, n: 'Den 2', t: 'Ronda → Vejer', c: '#d2462d', stay: 'Vejer de la Frontera', stayIn: 've Vejeru' },
    { a: 280, b: 490, n: 'Den 3', t: 'Vejer → Tarifa → Ronda', c: '#2f9e8f', stay: 'Ronda', stayIn: 'v Rondě' },
    { a: 490, b: 720, n: 'Den 4', t: 'Ronda → Granada', c: '#8b5cc4', stay: 'Granada', stayIn: 'v Granadě' },
    { a: 720, b: 946, n: 'Den 5', t: 'Granada → pobřeží → Málaga', c: '#3d7dd8', stay: 'Málaga', stayIn: 'v Málaze' }
  ];
  const CAT = { 'město': '#d2462d', 'vesnice': '#e2a21b', 'silnice': '#2f9e8f', 'výhled': '#3d7dd8', 'odbočka': '#8b5cc4' };
  const total = T[T.length - 1][2];
  const maxE = Math.max(...T.map(t => t[3]));
  const stageOf = km => STAGES.findIndex(s => km >= s.a && km < s.b);
  $('stats').innerHTML = `<span><b>${Math.round(total)} km</b>okruh</span><span><b>5</b>dní (návrh)</span><span><b>${fmt(maxE)} m</b>nejvýš</span><span><b>${POIS.length}</b>zajímavostí</span>`;

  /* ---------- map ---------- */
  const topo = L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', { maxZoom: 17, subdomains: 'abc', attribution: 'Mapa: © <a href="https://opentopomap.org">OpenTopoMap</a> (CC-BY-SA), data © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' });
  const osm = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' });
  const sat = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 18, attribution: 'Snímky © Esri, Maxar, Earthstar Geographics' });
  const map = L.map('map', { layers: [topo], zoomControl: true, tap: false });
  L.control.layers({ 'Turistická (reliéf)': topo, 'Silniční (OSM)': osm, 'Satelit': sat }, null, { position: 'topright' }).addTo(map);
  L.control.scale({ imperial: false }).addTo(map);

  const ll = t => [t[0], t[1]];
  const fullBounds = L.latLngBounds(T.map(ll));
  L.polyline(T.map(ll), { color: '#000', opacity: .45, weight: 8, interactive: false }).addTo(map);
  const stageLines = STAGES.map(s => L.polyline(T.filter(t => t[2] >= s.a - .1 && t[2] <= s.b + .1).map(ll), { color: s.c, weight: 5, interactive: false }).addTo(map));
  L.circleMarker(ll(T[0]), { radius: 7, color: '#fff', weight: 3, fillColor: '#18212b', fillOpacity: 1 }).bindTooltip('Start / cíl', { permanent: true, direction: 'bottom', offset: [0, 8] }).addTo(map);

  const poiMarkers = POIS.map((p, i) => L.circleMarker([p.lat, p.lon], { radius: 8, color: '#fff', weight: 2.5, fillColor: CAT[p.c] || '#555', fillOpacity: 1 })
    .bindTooltip(p.n, { direction: 'top', offset: [0, -8] })
    .on('click', e => { L.DomEvent.stopPropagation(e); selectPoi(i, false); })
    .addTo(map));
  const selRing = L.circleMarker([0, 0], { radius: 15, color: '#d2462d', weight: 3, fill: false, interactive: false });
  const selDot = L.circleMarker([0, 0], { radius: 6, color: '#fff', weight: 2, fillColor: '#d2462d', fillOpacity: 1, interactive: false });

  map.on('click', e => {
    const cp = map.latLngToContainerPoint(e.latlng);
    let bi = -1, bd = 1e9;
    for (let i = 0; i < T.length; i += 2) {
      const p = map.latLngToContainerPoint(ll(T[i]));
      const d = Math.hypot(p.x - cp.x, p.y - cp.y);
      if (d < bd) { bd = d; bi = i; }
    }
    if (bd < 30) selectPt(bi, false);
  });

  /* ---------- geometry ---------- */
  const R = 6371000, rad = x => x * Math.PI / 180;
  const distM = (a, b, c, d) => { // fast equirectangular, metres
    const x = rad(d - b) * Math.cos(rad((a + c) / 2)), y = rad(c - a);
    return Math.hypot(x, y) * R;
  };
  const nearestIdx = (lat, lon, from = 0, to = T.length - 1) => {
    let bi = from, bd = Infinity;
    for (let i = from; i <= to; i++) { const d = distM(lat, lon, T[i][0], T[i][1]); if (d < bd) { bd = d; bi = i; } }
    return [bi, bd];
  };
  const idxAtKm = km => { let lo = 0, hi = T.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (T[m][2] < km) lo = m + 1; else hi = m; } return lo; };

  /* ---------- profile ---------- */
  const prof = $('prof'), pw = $('profwrap');
  let selected = null, gpsKm = null;
  function drawProf() {
    const W = prof.clientWidth, H = prof.clientHeight; if (!W) return;
    const top = 14, bot = 20, X = km => km / total * W, Y = e => top + (1 - e / (maxE * 1.05)) * (H - top - bot);
    const step = Math.max(1, Math.floor(T.length / (W * 1.5)));
    let line = '';
    for (let i = 0; i < T.length; i += step) line += (line ? 'L' : 'M') + X(T[i][2]).toFixed(1) + ' ' + Y(T[i][3]).toFixed(1);
    const area = line + `L${W} ${H - bot}L0 ${H - bot}Z`;
    const st = STAGES.map((s, i) => `<rect x="${X(s.a)}" y="${H - bot}" width="${X(Math.min(s.b, total)) - X(s.a)}" height="4" fill="${s.c}"/><text x="${X(s.a) + 4}" y="${H - 5}" font-size="12" fill="currentColor" opacity=".7">${W > 520 ? s.n : i + 1}</text>` + (i ? `<line x1="${X(s.a)}" x2="${X(s.a)}" y1="${top}" y2="${H - bot}" stroke="currentColor" opacity=".4" stroke-dasharray="2 3"/>` : '')).join('');
    let cur = '';
    if (selected) {
      const km = selected.type === 'poi' ? POIS[selected.i].km : T[selected.i][2];
      cur += `<line x1="${X(km)}" x2="${X(km)}" y1="0" y2="${H - bot}" stroke="#d2462d" stroke-width="2"/>`;
    }
    if (gpsKm != null) cur += `<line x1="${X(gpsKm)}" x2="${X(gpsKm)}" y1="0" y2="${H - bot}" stroke="#1a73e8" stroke-width="3"/><circle cx="${X(gpsKm)}" cy="${Y(T[idxAtKm(gpsKm)][3])}" r="5" fill="#1a73e8" stroke="#fff" stroke-width="2"/>`;
    prof.innerHTML = `<path d="${area}" fill="currentColor" fill-opacity=".18"/><path d="${line}" fill="none" stroke="currentColor" stroke-width="1.2"/>${st}${cur}<text x="${W - 6}" y="12" text-anchor="end" font-size="12" fill="currentColor" opacity=".7">${fmt(maxE)} m</text>`;
  }
  new ResizeObserver(drawProf).observe(pw);
  let profDown = false;
  const profPick = e => { const r = prof.getBoundingClientRect(); const km = Math.max(0, Math.min(total, (e.clientX - r.left) / r.width * total)); selectPt(idxAtKm(km), true); };
  pw.addEventListener('pointerdown', e => { profDown = true; profPick(e); });
  pw.addEventListener('pointermove', e => { if (profDown) profPick(e); });
  addEventListener('pointerup', () => { profDown = false; });

  /* ---------- detail ---------- */
  const det = $('detail');
  const mapsLinks = (lat, lon) => navHTML(lat, lon) + `<div class="links"><a href="https://mapy.com/cs/zakladni?x=${lon}&y=${lat}&z=15&source=coor&id=${lon}%2C${lat}" target="_blank" rel="noopener">Zobrazit v Mapy.com</a><a href="https://www.google.com/maps/search/?api=1&query=${lat},${lon}" target="_blank" rel="noopener">Zobrazit v Google Maps</a><a class="sv" href="https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${lat},${lon}" target="_blank" rel="noopener">Street View</a></div>`;
  const nearby = (km, skip, ahead) => POIS.map((p, i) => ({ p, i, d: p.km - km }))
    .filter(o => o.i !== skip && (ahead ? o.d > 0.2 && o.d <= 80 : Math.abs(o.d) <= 40))
    .sort((a, b) => ahead ? a.d - b.d : Math.abs(a.d) - Math.abs(b.d)).slice(0, 4);
  const nearHTML = list => list.length ? `<ul class="near">${list.map(o => `<li><button data-poi="${o.i}"><span class="km">${o.d > 0 ? '+' : ''}${Math.round(o.d)} km</span><span>${esc(o.p.n)}</span></button></li>`).join('')}</ul>` : '<p class="meta">V okolí nic zapsaného.</p>';
  function showSel(lat, lon, dot) {
    selRing.setLatLng([lat, lon]).addTo(map);
    if (dot) selDot.setLatLng([lat, lon]).addTo(map); else selDot.remove();
  }
  function selectPoi(i, center) {
    selected = { type: 'poi', i };
    const p = POIS[i], st = STAGES[stageOf(p.km)];
    det.innerHTML = `<span class="tag" style="background:${CAT[p.c]};color:#fff">${esc(p.c)}</span><h2 style="margin-top:8px">${esc(p.n)}</h2>
      <div class="meta"><span>km ${p.km} z ${Math.round(total)}</span><span>${st ? esc(st.n + ' · ' + st.t) : ''}</span><span>${p.off < 1 ? 'přímo na trase' : esc(fmt(p.off, 1)) + ' km od trasy'}</span></div>
      <p style="margin:0">${esc(p.d)}</p><p class="tip">${esc(p.t)}</p>
      <div class="links ext">${p.w.map(([l, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener">Wikipedie (${esc(l)})</a>`).join('')}${p.ex.map(([l, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(l)}</a>`).join('')}</div>
      ${mapsLinks(p.lat, p.lon)}
      <h3 style="margin-top:18px">Poblíž na trase</h3>${nearHTML(nearby(p.km, i))}`;
    showSel(p.lat, p.lon, false);
    if (center) { followOff(); map.setView([p.lat, p.lon], Math.max(map.getZoom(), 12)); }
    drawProf(); markList();
  }
  function selectPt(i, center) {
    selected = { type: 'pt', i };
    const t = T[i], km = t[2], st = STAGES[stageOf(km)];
    det.innerHTML = `<span class="tag">bod trasy</span><div style="display:flex;gap:26px;flex-wrap:wrap;margin-top:10px"><div><div class="big">${Math.round(km)} km</div><div class="meta">od startu</div></div><div><div class="big">${fmt(t[3])} m</div><div class="meta">nad mořem</div></div><div><div class="big">${Math.round(total - km)} km</div><div class="meta">do cíle</div></div></div>
      <div class="meta">${st ? `<span>${esc(st.n + ' · ' + st.t)}</span><span>do konce etapy ${Math.max(0, Math.round(Math.min(st.b, total) - km))} km</span>` : ''}</div>${mapsLinks(t[0], t[1])}
      ${(() => { const f = nextFuel(km); return f ? `<p class="meta">Další benzinka: <b>${esc(f.n || 'bez názvu')}</b> za ${kmTxt(f.km - km)}${f.off >= 0.3 ? ' (' + fmt(f.off, 1) + ' km od trasy)' : ''}${priceTxt(f)}</p>` : ''; })()}${cheapHTML(km, 'meta')}
      <h3 style="margin-top:18px">Zajímavosti v okolí (±40 km)</h3>${nearHTML(nearby(km, -1))}`;
    showSel(t[0], t[1], true);
    if (center && !map.getBounds().contains(ll(t))) { followOff(); map.panTo(ll(t)); }
    drawProf(); markList();
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-poi]');
    if (b) { selectPoi(+b.dataset.poi, true); if (b.closest('#list')) document.querySelector('.mapwrap').scrollIntoView({ behavior: 'smooth' }); }
  });

  /* ---------- stages + list ---------- */
  const chips = $('chips'); let stage = -1;
  chips.innerHTML = `<button class="chip" data-s="-1" aria-pressed="true">Celá trasa</button>` + STAGES.map((s, i) => `<button class="chip" data-s="${i}" aria-pressed="false"><i style="background:${s.c}"></i>${s.n} · ${Math.round(Math.min(s.b, total) - s.a)} km</button>`).join('');
  chips.addEventListener('click', e => { const b = e.target.closest('[data-s]'); if (b) setStage(+b.dataset.s); });
  function setStage(i) {
    stage = i;
    chips.querySelectorAll('.chip').forEach(c => c.setAttribute('aria-pressed', String(+c.dataset.s === i)));
    stageLines.forEach((l, j) => l.setStyle({ opacity: i < 0 || i === j ? 1 : .3 }));
    followOff();
    if (i < 0) map.fitBounds(fullBounds, { padding: [20, 20] });
    else map.fitBounds(stageLines[i].getBounds(), { padding: [20, 20] });
    renderList();
  }
  const list = $('list');
  function renderList() {
    const arrival = stage <= 0 ? `<h3>Příjezd<span>${czDate(ARRIVE)} · noc v Málaze</span></h3><a class="staylink" href="${kayakUrl('Málaga', ARRIVE)}" target="_blank" rel="noopener">Ubytování v Málaze ${czDate(ARRIVE)} na Kayaku (od nejlevnějšího)</a>` : '';
    list.innerHTML = arrival + STAGES.map((s, si) => {
      if (stage >= 0 && si !== stage) return '';
      const night = addDays(ARRIVE, si + 1);
      const items = POIS.map((p, i) => ({ p, i })).filter(o => stageOf(o.p.km) === si);
      return `<h3><i style="width:12px;height:12px;border-radius:50%;background:${s.c};display:inline-block"></i>${s.n} · ${czDate(night)}<span>${esc(s.t)} · ${Math.round(Math.min(s.b, total) - s.a)} km</span></h3>` +
        `<a class="staylink" href="${kayakUrl(s.stay, night)}" target="_blank" rel="noopener">Ubytování ${esc(s.stayIn)} ${czDate(night)} na Kayaku (od nejlevnějšího)</a>` +
        items.map(o => `<button data-poi="${o.i}"><span class="km">km ${o.p.km}</span><span>${esc(o.p.n)}</span><span class="off">${o.p.off < 1 ? '' : esc(fmt(o.p.off, 1)) + ' km bokem'}</span></button>`).join('');
    }).join('');
    markList();
  }
  function markList() { list.querySelectorAll('[data-poi]').forEach(b => b.setAttribute('aria-current', String(!!selected && selected.type === 'poi' && +b.dataset.poi === selected.i))); }

  /* ---------- GPS ---------- */
  const gpsBtn = $('gpsbtn'), followBtn = $('followbtn'), bar = $('gpsbar');
  let watchId = null, follow = true, wake = null, me = null, acc = null, lastIdx = null, firstFix = true;
  function followOff() { follow = false; followBtn.setAttribute('aria-pressed', 'false'); }
  map.on('dragstart', followOff);
  followBtn.onclick = () => { follow = !follow; followBtn.setAttribute('aria-pressed', String(follow)); if (follow && me) map.panTo(me.getLatLng()); };
  async function keepAwake() {
    try { if ('wakeLock' in navigator && document.visibilityState === 'visible') wake = await navigator.wakeLock.request('screen'); } catch (e) { wake = null; }
  }
  document.addEventListener('visibilitychange', () => { if (watchId != null && document.visibilityState === 'visible') keepAwake(); });
  function stopGps() {
    if (watchId != null) navigator.geolocation.clearWatch(watchId);
    watchId = null; gpsKm = null; lastIdx = null; lastPos = null;
    if (wake) { wake.release().catch(() => {}); wake = null; }
    me && me.remove(); acc && acc.remove(); me = acc = null;
    gpsBtn.setAttribute('aria-pressed', 'false'); gpsBtn.textContent = 'Moje poloha';
    followBtn.hidden = true; bar.hidden = true; drawProf();
  }
  function startGps() {
    if (!('geolocation' in navigator)) { bar.hidden = false; bar.innerHTML = '<div class="wide">Tento prohlížeč neumí zjistit polohu.</div>'; return; }
    gpsBtn.setAttribute('aria-pressed', 'true'); gpsBtn.textContent = 'Vypnout polohu';
    followBtn.hidden = false; follow = true; followBtn.setAttribute('aria-pressed', 'true'); firstFix = true;
    bar.hidden = false; bar.innerHTML = '<div class="wide">Hledám GPS signál…</div>';
    keepAwake();
    watchId = navigator.geolocation.watchPosition(onPos, onErr, { enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 });
  }
  gpsBtn.onclick = () => (watchId == null ? startGps() : stopGps());
  function onErr(e) {
    bar.hidden = false;
    bar.innerHTML = `<div class="wide">${e.code === 1 ? 'Přístup k poloze je zakázaný. Povol ho v nastavení prohlížeče pro tuto stránku.' : 'Polohu se nedaří zjistit (' + esc(e.message || 'neznámá chyba') + '). Zkouším dál.'}</div>`;
    if (e.code === 1) { watchId != null && navigator.geolocation.clearWatch(watchId); watchId = null; gpsBtn.setAttribute('aria-pressed', 'false'); gpsBtn.textContent = 'Moje poloha'; followBtn.hidden = true; }
  }
  function onPos(pos) {
    const { latitude: lat, longitude: lon, accuracy, speed } = pos.coords;
    lastPos = [lat, lon];
    if (!me) {
      me = L.marker([lat, lon], { icon: L.divIcon({ className: '', html: '<div class="gpsdot"></div>', iconSize: [18, 18], iconAnchor: [9, 9] }), interactive: false, zIndexOffset: 1000 }).addTo(map);
      acc = L.circle([lat, lon], { radius: accuracy, color: '#1a73e8', weight: 1, fillOpacity: .12, interactive: false }).addTo(map);
    } else { me.setLatLng([lat, lon]); acc.setLatLng([lat, lon]).setRadius(accuracy); }
    // snap: search near the last known position first (the loop passes Ronda twice)
    let idx, off;
    if (lastIdx != null) {
      const from = idxAtKm(Math.max(0, T[lastIdx][2] - 15)), to = idxAtKm(Math.min(total, T[lastIdx][2] + 60));
      [idx, off] = nearestIdx(lat, lon, from, to);
      if (off > 1500) [idx, off] = nearestIdx(lat, lon);
    } else [idx, off] = nearestIdx(lat, lon);
    const km = T[idx][2];
    const onRoute = off <= 1500;
    if (onRoute) lastIdx = idx;
    gpsKm = km;
    const si = stageOf(km), st = STAGES[si];
    const next = nearby(km, -1, true)[0];
    const offTxt = off < 1000 ? fmt(Math.round(off / 10) * 10) + ' m' : fmt(off / 1000, 1) + ' km';
    bar.innerHTML = `
      <div><div class="v">${fmt(km, 1)} km</div><div class="l">${onRoute ? 'na trase' : 'nejbližší bod trasy'}</div></div>
      <div><div class="v">${offTxt}</div><div class="l">od trasy</div></div>
      <div><div class="v">${fmt(T[idx][3])} m</div><div class="l">nadmořská výška trasy</div></div>
      ${st ? `<div><div class="v">${fmt(Math.max(0, Math.min(st.b, total) - km), 0)} km</div><div class="l">do konce: ${esc(st.n)}</div></div>` : ''}
      <div><div class="v">${fmt(total - km, 0)} km</div><div class="l">do cíle</div></div>
      ${speed != null && !isNaN(speed) ? `<div><div class="v">${fmt(speed * 3.6)} km/h</div><div class="l">rychlost</div></div>` : ''}
      <div class="wide">${next ? `Další zajímavost: <button data-poi="${next.i}" style="all:unset;cursor:pointer;font-weight:700;text-decoration:underline">${esc(next.p.n)}</button> za ${kmTxt(next.d)}` : 'Žádná další zajímavost v příštích 80 km.'} · přesnost GPS ±${fmt(accuracy)} m</div>
      ${(() => { const f = nextFuel(km); return f ? `<div class="wide">Další benzinka: <b>${esc(f.n || 'bez názvu')}</b> za ${kmTxt(f.km - km)}${f.off >= 0.3 ? ' (' + fmt(f.off, 1) + ' km od trasy)' : ''}${priceTxt(f)}${navHTML(f.lat, f.lon, 'nav onbar')}</div>` : ''; })()}
      ${(() => { const c = cheapestAhead(km), f = nextFuel(km); return c && (!f || c.id !== f.id) ? cheapHTML(km, 'wide') : ''; })()}`;
    if (follow) firstFix ? map.setView([lat, lon], Math.max(map.getZoom(), 13)) : map.panTo([lat, lon], { animate: true });
    firstFix = false;
    drawProf();
  }

  /* ---------- benzinky a potraviny (OpenStreetMap) ---------- */
  if ((OSM && OSM.items.length) || FUEL.length) {
    const SHOPT = { supermarket: 'supermarket', convenience: 'večerka', grocery: 'potraviny', greengrocer: 'zelenina a ovoce', bakery: 'pekárna' };
    const canvas = L.canvas({ padding: .5 });
    const STAYT = { hotel: 'hotel', motel: 'motel', hostel: 'hostel', guest_house: 'penzion', apartment: 'apartmán', chalet: 'chata', camp_site: 'kemp' };
    // noci, které připadají v úvahu pro ubytování (do 6 km od města, kde se podle plánu spí)
    const NIGHTS = [{ d: ARRIVE, town: 'Málaga' }, ...STAGES.map((s, i) => ({ d: addDays(ARRIVE, i + 1), town: s.stay }))];
    const nearTown = (x, km = 6) => Object.entries(TOWN).filter(([, c]) => distM(x.lat, x.lon, c[0], c[1]) <= km * 1000).map(([t]) => t);
    const nightsNear = x => { const ts = nearTown(x); return NIGHTS.filter(n => ts.includes(n.town)).map(n => n.d); };
    const popStay = x => {
      const name = x.n || 'Ubytování bez názvu';
      const stars = /^[1-5]/.test(x.st || '') ? ' · ' + '★'.repeat(parseInt(x.st, 10)) : '';
      const q = x.n ? x.n + (x.c ? ', ' + x.c : '') : '';
      return `<div class="osmpop"><b>${esc(name)}</b><div class="m">${esc(STAYT[x.s] || 'ubytování')}${stars}${x.c ? ' · ' + esc(x.c) : ''}</div>
        <div class="m">km ${fmt(x.km, 0)} trasy · ${x.off < 0.1 ? 'přímo u trasy' : fmt(x.off, 1) + ' km od trasy'}</div>
        ${x.ph ? `<div class="m">Telefon: <a href="tel:${esc(x.ph.replace(/[^+\d]/g, ''))}">${esc(x.ph)}</a></div>` : ''}
        ${(() => { const town = nearTown(x)[0]; const ns = town ? NIGHTS.filter(n => n.town === town).map(n => n.d) : [];
          return `<div class="nav small"><span>Ceny a volno:</span>${ns.map(n => `<a class="navbtn stay" href="${kayakUrl(town, n)}" target="_blank" rel="noopener">Kayak ${czDate(n)}</a>`).join('')}${q ? `<a class="navbtn stay" href="https://www.google.com/search?q=${encodeURIComponent(q + ' hotel')}" target="_blank" rel="noopener">Google</a>` : ''}</div>${ns.length ? '<div class="m">Kayak ukáže ubytování v celém městě od nejlevnějšího, tento hotel si v něm najdeš podle názvu.</div>' : ''}`; })()}
        ${x.w && /^https?:\/\//.test(x.w) ? `<div class="m" style="margin-top:6px"><a href="${esc(x.w)}" target="_blank" rel="noopener">Web ubytování</a></div>` : ''}
        ${navHTML(x.lat, x.lon, 'nav small')}</div>`;
    };
    const pop = x => {
      if (x.t === 'stay') return popStay(x);
      const kind = x.t === 'fuel' ? 'Benzinka' : (SHOPT[x.s] || 'obchod');
      const name = x.n || (x.t === 'fuel' ? 'Benzinka bez názvu' : 'Obchod bez názvu');
      return `<div class="osmpop"><b>${esc(name)}</b><div class="m">${esc(kind)}${x.b && x.b !== x.n ? ' · ' + esc(x.b) : ''}</div>
        <div class="m">km ${fmt(x.km, 0)} trasy · ${x.off < 0.1 ? 'přímo u trasy' : fmt(x.off, 1) + ' km od trasy'}</div>
        ${x.a ? `<div class="m">${esc(x.a)}</div>` : ''}
        ${x.h ? `<div class="m">Otevřeno: ${esc(hoursCz(x.h))}</div>` : '<div class="m">Otevírací doba neuvedena</div>'}
        ${x.p95 || x.p98 || x.pd ? `<div class="prices"><span>95<b>${eur(x.p95)}</b></span><span>98<b>${eur(x.p98)}</b></span><span>nafta<b>${eur(x.pd)}</b></span></div><div class="m">Ceny k ${esc(PRICES.fecha)}${ageTxt()}</div>` : ''}
        ${navHTML(x.lat, x.lon, 'nav small')}
        <div style="margin-top:6px"><a href="https://mapy.com/cs/zakladni?x=${x.lon}&y=${x.lat}&z=17&source=coor&id=${x.lon}%2C${x.lat}" target="_blank" rel="noopener">Mapy.com</a><a href="https://www.google.com/maps/search/?api=1&query=${x.lat},${x.lon}" target="_blank" rel="noopener">Google Maps</a></div></div>`;
    };
    // čtvercová značka na canvasu (potraviny), aby se nepletla s kulatými benzinkami
    L.Canvas.include({
      _updateSquare(layer) {
        if (!this._drawing || layer._empty()) return;
        const p = layer._point, ctx = this._ctx, r = layer._radius;
        this._layers[layer._leaflet_id] = layer;
        ctx.beginPath(); ctx.rect(p.x - r, p.y - r, r * 2, r * 2);
        this._fillStroke(ctx, layer);
      }
    });
    const Square = L.CircleMarker.extend({ _updatePath() { this._renderer._updateSquare(this); } });
    // kosočtverec (ubytování)
    L.Canvas.include({
      _updateDiamond(layer) {
        if (!this._drawing || layer._empty()) return;
        const p = layer._point, ctx = this._ctx, r = layer._radius * 1.35;
        this._layers[layer._leaflet_id] = layer;
        ctx.beginPath(); ctx.moveTo(p.x, p.y - r); ctx.lineTo(p.x + r, p.y); ctx.lineTo(p.x, p.y + r); ctx.lineTo(p.x - r, p.y); ctx.closePath();
        this._fillStroke(ctx, layer);
      }
    });
    const Diamond = L.CircleMarker.extend({ _updatePath() { this._renderer._updateDiamond(this); } });
    const mkStay = x => new Diamond([x.lat, x.lon], { renderer: canvas, radius: 5.5, color: '#fff', weight: 2, fillColor: '#1d4ed8', fillOpacity: 1 }).bindPopup(() => pop(x));
    const mk = (x, color, r) => L.circleMarker([x.lat, x.lon], { renderer: canvas, radius: r, color: '#fff', weight: 2, fillColor: color, fillOpacity: 1 }).bindPopup(() => pop(x));
    const mkShop = x => new Square([x.lat, x.lon], { renderer: canvas, radius: 4.5, color: '#4a3b00', weight: 1.5, fillColor: '#ffd23f', fillOpacity: 1 }).bindPopup(() => pop(x));
    const fuelLayer = L.layerGroup(FUEL.map(x => L.circleMarker([x.lat, x.lon], { renderer: canvas, radius: 6, color: '#111', weight: 2, fillColor: fuelColor(x), fillOpacity: 1 }).bindPopup(() => pop(x))));
    const shopLayer = L.layerGroup(OSM ? OSM.items.filter(x => x.t === 'shop').map(mkShop) : []);
    const stays = OSM ? OSM.items.filter(x => x.t === 'stay') : [];
    const stayLayer = L.layerGroup();
    const STAYG = { hotel: ['hotel', 'motel'], pen: ['guest_house', 'hostel'], apt: ['apartment', 'chalet'], camp: ['camp_site'] };
    let sf = { hotel: true, pen: true, apt: false, camp: false, ends: true };
    try { Object.assign(sf, JSON.parse(localStorage.getItem('stayFilter') || '{}')); } catch (e) {}
    const stayMarkers = stays.map(x => [x, mkStay(x)]);
    const sfBar = $('stayfilter');
    function applyStayFilter() {
      const types = Object.entries(STAYG).filter(([k]) => sf[k]).flatMap(([, v]) => v);
      stayLayer.clearLayers();
      let n = 0;
      for (const [x, m] of stayMarkers) {
        if (!x.n || !types.includes(x.s) || (sf.ends && !nearTown(x).length)) continue;
        stayLayer.addLayer(m); n++;
      }
      sfBar.querySelectorAll('[data-f]').forEach(b => b.setAttribute('aria-pressed', String(!!sf[b.dataset.f])));
      $('sfcount').textContent = `Zobrazeno ${n} z ${stays.length}`;
      try { localStorage.setItem('stayFilter', JSON.stringify(sf)); } catch (e) {}
    }
    sfBar.addEventListener('click', e => { const b = e.target.closest('[data-f]'); if (b) { sf[b.dataset.f] = !sf[b.dataset.f]; applyStayFilter(); } });
    applyStayFilter();
    if (!stays.length) $('stayLabel').hidden = true;
    const box = $('poitoggle'); box.hidden = false;
    const bind = (id, layer, key) => {
      const cb = $(id);
      let on = false; try { on = localStorage.getItem(key) === '1'; } catch (e) {}
      cb.checked = on; if (on) layer.addTo(map);
      cb.addEventListener('change', () => {
        cb.checked ? layer.addTo(map) : layer.remove();
        try { localStorage.setItem(key, cb.checked ? '1' : '0'); } catch (e) {}
      });
    };
    bind('showFuel', fuelLayer, 'showFuel');
    bind('showShop', shopLayer, 'showShop');
    bind('showStay', stayLayer, 'showStay');
    const syncSf = () => { sfBar.hidden = !$('showStay').checked; };
    $('showStay').addEventListener('change', syncSf); syncSf();
    const nShops = OSM ? OSM.items.filter(x => x.t === 'shop').length : 0;
    $('osmnote').textContent = (PRICES ? `Benzinky a ceny paliv: MITECO (Geoportal de Gasolineras), ceny k ${PRICES.fecha}${ageTxt()}, ${FUEL.length} stanic do 2 km od trasy. Barva podle ceny 95: zelená nejlevnější třetina, oranžová střední, červená nejdražší; potraviny jsou žluté čtverečky. ` : '') +
      (OSM ? `Obchody${PRICES ? '' : ' a benzinky'}: OpenStreetMap, stav k ${OSM.generated} (${nShops} obchodů do 1 km${stays.length ? ` a ${stays.length} ubytování do 2 km` : ''} od trasy). ` : '') + `Otevírací doby nemusí být aktuální, v únoru mají zvlášť menší obchody ve vesnicích kratší otevírací dobu a siestu.`;
  }

  /* ---------- start ---------- */
  setStage(-1);
  renderList();
  selectPoi(POIS.findIndex(p => p.n.startsWith('Ronda')), false);
  map.fitBounds(fullBounds, { padding: [20, 20] });

  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
