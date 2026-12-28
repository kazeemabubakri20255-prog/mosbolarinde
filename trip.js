const MAPLIBRE = '/vendor/maplibre/maplibre-gl';
const STYLE = 'https://tiles.openfreemap.org/styles/liberty';
const DRIVE_MS = 34000;

const rad = d => d * Math.PI / 180;
const clamp = (v, a, b) => Math.min(Math.max(v, a), b);

export function distance([x1, y1], [x2, y2]) {
  const h = Math.sin(rad(y2 - y1) / 2) ** 2 + Math.cos(rad(y1)) * Math.cos(rad(y2)) * Math.sin(rad(x2 - x1) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}
function bearing([x1, y1], [x2, y2]) {
  const y = Math.sin(rad(x2 - x1)) * Math.cos(rad(y2));
  const x = Math.cos(rad(y1)) * Math.sin(rad(y2)) - Math.sin(rad(y1)) * Math.cos(rad(y2)) * Math.cos(rad(x2 - x1));
  return Math.atan2(y, x) * 180 / Math.PI;
}
const turn = (a, b) => ((b - a + 540) % 360) - 180;

function decode(s) {
  const pts = [];
  let i = 0, lat = 0, lng = 0;
  const next = () => {
    let b, shift = 0, v = 0;
    do { b = s.charCodeAt(i++) - 63; v |= (b & 31) << shift; shift += 5; } while (b >= 32);
    return v & 1 ? ~(v >> 1) : v >> 1;
  };
  while (i < s.length) { lat += next(); lng += next(); pts.push([lng / 1e5, lat / 1e5]); }
  return pts;
}

class Road {
  constructor({ km, min, line }) {
    this.km = km;
    this.min = min;
    this.pts = decode(line);
    this.sum = [0];
    for (let i = 1; i < this.pts.length; i++) this.sum.push(this.sum[i - 1] + distance(this.pts[i - 1], this.pts[i]));
    this.len = this.sum.at(-1);
  }
  at(f) {
    const d = clamp(f, 0, 1) * this.len;
    let lo = 0, hi = this.sum.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (this.sum[m] <= d) lo = m; else hi = m; }
    const k = (d - this.sum[lo]) / (this.sum[hi] - this.sum[lo] || 1), a = this.pts[lo], b = this.pts[hi];
    return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
  }
  // nearest point on the road: how far along it is, and how far away
  near(p) {
    let best = { km: Infinity, f: 0 };
    const kx = Math.cos(rad(p[1]));
    for (let i = 1; i < this.pts.length; i++) {
      const a = this.pts[i - 1], b = this.pts[i];
      const dx = (b[0] - a[0]) * kx, dy = b[1] - a[1], len = dx * dx + dy * dy;
      const t = len ? clamp(((p[0] - a[0]) * kx * dx + (p[1] - a[1]) * dy) / len, 0, 1) : 0;
      const km = distance(p, [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      if (km < best.km) best = { km, f: (this.sum[i - 1] + (this.sum[i] - this.sum[i - 1]) * t) / this.len };
    }
    return best;
  }
}

const cars = {
  small: ['#c4183f', 30, 58], big: ['#17365f', 34, 64], bus: ['#f5b700', 34, 72], truck: ['#0b4fb0', 36, 92],
};
function carSvg(kind) {
  const [c, w, h] = cars[kind];
  const cab = kind === 'truck' ? `<rect x="3" y="30" width="${w - 6}" height="${h - 33}" rx="4" fill="#f4f5f7"/><path d="M8 ${h - 12}V38M${w - 8} ${h - 12}V38" stroke="#cfd5dd" stroke-width="2"/>` :
    `<path d="M7 ${h * .72}H${w - 7}L${w - 9} ${h * .84}H9Z" fill="#1c2a3a"/><rect x="7" y="${h * .42}" width="${w - 14}" height="${h * .28}" rx="3" fill="#fff" opacity=".22"/>`;
  return `<svg width="${w + 12}" height="${h + 12}" viewBox="-6 -6 ${w + 12} ${h + 12}" aria-hidden="true">
    <rect x="-1" y="2" width="${w + 5}" height="${h + 1}" rx="10" fill="#101a2c" opacity=".25"/>
    <rect width="${w}" height="${h}" rx="9" fill="${c}"/><rect x="1.5" y="1.5" width="${w - 3}" height="${h - 3}" rx="8" fill="none" stroke="#fff" stroke-opacity=".5"/>
    <path d="M6 ${kind === 'truck' ? 17 : h * .33}Q${w / 2} ${kind === 'truck' ? 9 : h * .23} ${w - 6} ${kind === 'truck' ? 17 : h * .33}L${w - 8} ${kind === 'truck' ? 25 : h * .42}H8Z" fill="#1c2a3a"/>${cab}
    <path d="M4 4H10M${w - 10} 4H${w - 4}" stroke="#fff6c9" stroke-width="4" stroke-linecap="round"/><path d="M4 ${h - 3}H10M${w - 10} ${h - 3}H${w - 4}" stroke="#ff5a5a" stroke-width="3" stroke-linecap="round"/></svg>`;
}
const pin = c => `<svg width="34" height="48" viewBox="0 0 40 58" aria-hidden="true"><path d="M20 57C16 41 2 31 2 18a18 17 0 0 1 36 0C38 31 24 41 20 57Z" fill="${c[0]}" stroke="#fff" stroke-width="2.5"/><path d="M20 8c1 5 8 8 8 14a8 7.5 0 0 1-16 0c0-6 7-9 8-14Z" fill="#fff"/></svg>`;

const script = src => new Promise((ok, no) => {
  if (window.maplibregl) return ok();
  const s = document.createElement('script');
  s.src = src; s.onload = ok; s.onerror = () => { s.remove(); no(new Error('map script failed')); };
  document.head.append(s);
});

const circle = ([x, y], km) => {
  const ring = [];
  for (let i = 0; i <= 48; i++) {
    const a = i / 48 * 2 * Math.PI;
    ring.push([x + Math.cos(a) * km / (111.3 * Math.cos(rad(y))), y + Math.sin(a) * km / 111.3]);
  }
  return { type: 'Polygon', coordinates: [ring] };
};

export async function createTrip({ el, places, colours, onUpdate, onPass, onLive, onView }) {
  const css = document.createElement('link');
  css.rel = 'stylesheet'; css.href = `${MAPLIBRE}.css`;
  document.head.append(css);
  await script(`${MAPLIBRE}.js`);
  const gl = window.maplibregl;

  const map = new gl.Map({
    container: el, style: STYLE, center: [3.68, 6.95], zoom: 8.6, attributionControl: { compact: true },
    cooperativeGestures: true, maxPitch: 72, fadeDuration: 0,
  });
  map.addControl(new gl.NavigationControl({ visualizePitch: true }), 'top-right');
  // only the style has to arrive before the road can be drawn, the tiles fill in behind it
  try {
    await new Promise((ok, no) => { map.once('style.load', ok); setTimeout(() => no(new Error('map timed out')), 40000); });
  } catch (err) { map.remove(); throw err; }

  const tint = {
    background: ['background-color', '#e3edd0'], park: ['fill-color', '#b5dc9a'], landcover_wood: ['fill-color', '#9ccf86'], landcover_grass: ['fill-color', '#c3e3a4'],
    landuse_residential: ['fill-color', '#f3dcc0'], water: ['fill-color', '#5fb2ea'], waterway_river: ['line-color', '#5fb2ea'],
    road_motorway: ['line-color', '#ff9d3c'], bridge_motorway: ['line-color', '#ff9d3c'], road_trunk_primary: ['line-color', '#ffc94d'], bridge_trunk_primary: ['line-color', '#ffc94d'],
  };
  for (const [id, [prop, value]] of Object.entries(tint)) if (map.getLayer(id)) map.setPaintProperty(id, prop, value);
  if (map.getLayer('landuse_residential')) map.setPaintProperty('landuse_residential', 'fill-opacity', .75);
  map.setSky?.({ 'sky-color': '#7fbdf0', 'horizon-color': '#ffe3bd', 'fog-color': '#eef4e4', 'sky-horizon-blend': .6, 'horizon-fog-blend': .5, 'fog-ground-blend': .75 });

  setTimeout(() => el.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show'), 6000);

  map.addSource('road', { type: 'geojson', lineMetrics: true, data: { type: 'LineString', coordinates: [] } });
  const under = map.getStyle().layers.find(l => l.type === 'symbol')?.id;
  const width = k => ['interpolate', ['linear'], ['zoom'], 7, 4 * k, 12, 9 * k, 16, 20 * k];
  const round = { 'line-cap': 'round', 'line-join': 'round' };
  const empty = { type: 'FeatureCollection', features: [] };
  map.addSource('sure', { type: 'geojson', data: empty });
  map.addSource('link', { type: 'geojson', data: empty });
  map.addLayer({ id: 'sure', type: 'fill', source: 'sure', paint: { 'fill-color': '#1a73ff', 'fill-opacity': .16 } }, under);
  map.addLayer({ id: 'road-edge', type: 'line', source: 'road', layout: round, paint: { 'line-color': '#fff', 'line-width': width(1.5) } }, under);
  map.addLayer({ id: 'road-fill', type: 'line', source: 'road', layout: round, paint: { 'line-color': '#0b4fb0', 'line-width': width(1) } }, under);

  map.addLayer({ id: 'link', type: 'line', source: 'link', paint: { 'line-color': '#1a73ff', 'line-width': 4, 'line-dasharray': [1.2, 1.4] } }, under);

  const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
  const carEl = document.createElement('div');
  carEl.className = 'car';
  const car = new gl.Marker({ element: carEl, rotationAlignment: 'map', pitchAlignment: 'map' }).setLngLat([3.5, 6.6]);
  const meEl = document.createElement('div');
  meEl.className = 'me';
  const me = new gl.Marker({ element: meEl });
  const pins = Object.entries(places).filter(([, p]) => p.station).map(([id, p]) => {
    const e = document.createElement('div');
    e.className = `pin${id === 'sotubo' ? ' side' : ''}`;
    e.innerHTML = `${pin(colours[id])}<span></span>`;
    e.lastChild.textContent = id === 'sotubo' ? 'Sotubo' : p.name;
    return { id, at: p.at, el: e, marker: new gl.Marker({ element: e, anchor: 'bottom' }).setLngLat(p.at).addTo(map) };
  });
  const endEl = document.createElement('div');
  endEl.className = 'end';
  const end = new gl.Marker({ element: endEl, anchor: 'bottom' });

  let road = null, f = 0, playing = false, follow = true, wide = true, raf = 0, last = 0, head = 0, stops = [], watch = null, ease = 0;
  let fix = null, anchor = null, movedAt = 0, kmh = 0, beat = 0;

  // room for the pins, their names and the buttons on top of the map
  const pad = () => el.clientWidth > 700 ? { left: 90, right: 100, top: 140, bottom: 44 } : { left: 92, right: 130, top: 138, bottom: 80 };
  const view = v => { if (v !== wide) { wide = v; onView(v); } };
  const overview = (ms = 1400) => {
    if (!road) return;
    view(true);
    const b = new gl.LngLatBounds();
    road.pts.forEach(p => b.extend(p));
    if (fix) b.extend(fix.at);
    map.setPadding({ left: 0, right: 0, top: 0, bottom: 0 });
    map.fitBounds(b, { padding: pad(), pitch: 0, bearing: 0, duration: calm ? 0 : ms });
  };

  // the faster the car crosses the ground, the higher the camera sits
  const chaseZoom = () => clamp(Math.log2(78271 * 270 / (road.len * 1000 / (DRIVE_MS / 1000))), 10.8, 14);

  function draw(dt = 16) {
    const p = road.at(f), ahead = road.at(f + clamp(1.2 / road.len, .002, .03));
    if (f < .999) head += turn(head, bearing(p, ahead)) * (playing ? 1 - .88 ** (dt / 16) : 1);
    car.setLngLat(p).setRotation(head);
    map.setPaintProperty('road-fill', 'line-gradient', ['step', ['line-progress'], '#c4183f', clamp(f, .0001, .9999), '#0b4fb0']);
    onUpdate({ f, playing, km: road.km, min: road.min });
    const s = stops.find(s => !s.done && f >= s.f);
    if (s) { s.done = true; if (s.f > .015 && s.f < .985) onPass(s.id); }
  }
  function frame(now) {
    raf = 0;
    if (!playing) return;
    const dt = Math.min(now - last, 60);
    last = now;
    f = Math.min(f + dt / DRIVE_MS, 1);
    if (f >= 1) playing = false;
    draw(dt);
    if (follow && f < 1) {
      const by = r => 1 - (1 - r) ** (dt / 16);
      ease = Math.min(ease + dt / 1600, 1);
      const k = 1 - (1 - ease) ** 3, c = map.getCenter(), to = car.getLngLat();
      map.jumpTo({
        center: ease < 1 ? [c.lng + (to.lng - c.lng) * by(.05 + k * .3), c.lat + (to.lat - c.lat) * by(.05 + k * .3)] : to,
        zoom: map.getZoom() + (chaseZoom() - map.getZoom()) * by(.05),
        pitch: map.getPitch() + (64 - map.getPitch()) * by(.05),
        bearing: map.getBearing() + turn(map.getBearing(), head) * by(.045),
        padding: { left: 0, right: 0, top: el.clientHeight * .3, bottom: 0 },
      });
    }
    if (playing) raf = requestAnimationFrame(frame);
    else setTimeout(() => { if (!playing) overview(2200); }, 900);
  }

  // live mode: nothing here moves unless the device reports a new position
  function live() {
    if (!fix) return;
    const n = road.near(fix.at), moving = Date.now() - movedAt < 20000;
    f = n.f;
    map.setPaintProperty('road-fill', 'line-gradient', ['step', ['line-progress'], '#9fb0c6', clamp(f, .0001, .9999), '#0b4fb0']);
    map.getSource('sure').setData(circle(fix.at, fix.acc));
    map.getSource('link').setData(n.km > .08 ? { type: 'LineString', coordinates: [fix.at, road.at(f)] } : empty);
    meEl.classList.toggle('moving', moving);
    onLive({ moving, kmh: moving ? kmh : 0, away: n.km, acc: fix.acc, km: n.km + road.km * (1 - f), min: road.min * (1 - f) + n.km / 30 * 60 });
    const s = stops.find(s => !s.done && f >= s.f);
    if (s) { s.done = true; if (moving) onPass(s.id); }
  }
  function located({ coords }) {
    const at = [coords.longitude, coords.latitude], acc = coords.accuracy / 1000, first = !fix;
    if (first) anchor = { at, t: Date.now() };
    const gone = distance(anchor.at, at);
    if (coords.speed > 1 || gone > Math.max(acc * 1.5, .03)) {
      const pace = coords.speed > 1 ? coords.speed * 3.6 : gone / Math.max((Date.now() - anchor.t) / 3.6e6, .0005);
      // indoors the reported position can leap about, which looks like impossible speed
      if (!first && pace < 180) { movedAt = Date.now(); kmh = pace; }
      anchor = { at, t: Date.now() };
    }
    fix = { at, acc };
    me.setLngLat(at).addTo(map);
    return first;
  }

  const api = {
    set(route, to, kind, name) {
      api.pause();
      road = new Road(route);
      f = 0; head = bearing(road.at(0), road.at(.01));
      stops = pins.map(p => ({ id: p.id, ...road.near(p.at) })).filter(s => s.km < 1.5).sort((a, b) => a.f - b.f);
      pins.forEach(p => p.el.classList.toggle('on', stops.some(s => s.id === p.id)));
      map.getSource('road').setData({ type: 'LineString', coordinates: road.pts });
      api.vehicle(kind);
      endEl.textContent = name;
      if (pins.some(p => p.id === to)) end.remove(); else end.setLngLat(road.at(1)).addTo(map);
      if (watch !== null) {
        const here = fix ? road.near(fix.at).f : 0;
        stops.forEach(s => { s.done = s.f <= here; });
        live();
      } else { car.addTo(map); draw(); }
      overview();
      return stops.map(s => s.id);
    },
    vehicle(kind) { carEl.innerHTML = carSvg(kind); },
    play() {
      if (!road || watch !== null) return;
      if (calm) return overview();
      if (f >= 1) { f = 0; stops.forEach(s => { s.done = false; }); }
      playing = true; ease = 0; last = performance.now();
      map.stop();
      if (follow) view(false);
      raf ||= requestAnimationFrame(frame);
      draw();
    },
    pause() { playing = false; cancelAnimationFrame(raf); raf = 0; if (road && watch === null) draw(); },
    seek(v) {
      if (watch !== null) return;
      f = v;
      stops.forEach(s => { s.done = s.f <= f; });
      if (!playing) { head = bearing(road.at(f), road.at(f + .004)); if (!wide) map.easeTo({ center: road.at(f), duration: 200 }); }
      draw();
    },
    follow(on) {
      follow = on; ease = 0;
      if (!on) return overview();
      view(false);
      if (watch !== null) return fix && map.easeTo({ center: fix.at, zoom: 13.5, pitch: 0, bearing: 0, padding: { left: 0, right: 0, top: 0, bottom: 0 }, duration: 900 });
      if (!playing && road) map.easeTo({ center: road.at(f), zoom: chaseZoom(), pitch: 64, bearing: head, duration: 900 });
    },
    startLive(ready, failed) {
      api.pause();
      car.remove();
      fix = null; movedAt = 0; kmh = 0;
      watch = navigator.geolocation.watchPosition(p => {
        if (located(p)) ready(fix.at);
        else { live(); if (follow && !wide && Date.now() - movedAt < 20000) map.easeTo({ center: fix.at, duration: 900 }); }
      }, e => { if (!fix) { api.stopLive(); failed(e); } }, { enableHighAccuracy: true, maximumAge: 0, timeout: 25000 });
      beat = setInterval(live, 5000);
    },
    stopLive() {
      if (watch !== null) navigator.geolocation.clearWatch(watch);
      clearInterval(beat);
      watch = null; fix = null;
      me.remove();
      map.getSource('sure').setData(empty);
      map.getSource('link').setData(empty);
      f = 0;
      stops.forEach(s => { s.done = false; });
      if (road) { head = bearing(road.at(0), road.at(.01)); car.addTo(map); draw(); overview(); }
    },
    get wide() { return wide; },
    get playing() { return playing; },
    get live() { return watch !== null; },
  };
  new ResizeObserver(() => { map.resize(); if (wide) overview(0); }).observe(el);
  return api;
}
