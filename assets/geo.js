/* Shared live-data layer: air quality (Open-Meteo / CAMS model) and earthquakes (USGS).
   No API keys. Every result carries the time it was fetched so pages can show stale data honestly. */
(function (root) {
  'use strict';
  // name, latitude, longitude. The first ten are the headline cities.
  const CITIES = [
    ['Lahore', 31.55, 74.34], ['Islamabad', 33.69, 73.06], ['Rawalpindi', 33.60, 73.05], ['Karachi', 24.86, 67.01],
    ['Peshawar', 34.01, 71.58], ['Quetta', 30.18, 66.98], ['Faisalabad', 31.42, 73.08], ['Multan', 30.20, 71.47],
    ['Gujranwala', 32.16, 74.19], ['Sialkot', 32.49, 74.53], ['Bahawalpur', 29.40, 71.68], ['Sargodha', 32.08, 72.67],
    ['D.I. Khan', 31.83, 70.90], ['Hyderabad', 25.40, 68.37], ['Sukkur', 27.70, 68.86], ['Jacobabad', 28.28, 68.44],
    ['Gwadar', 25.12, 62.32], ['Gilgit', 35.92, 74.31], ['Skardu', 35.30, 75.62], ['Muzaffarabad', 34.37, 73.47]
  ].map(([name, lat, lon]) => ({ name, lat, lon }));
  const AIR_URL = 'https://air-quality-api.open-meteo.com/v1/air-quality';
  const QUAKE_URL = 'https://earthquake.usgs.gov/fdsnws/event/1/query';
  const REGION = { minlatitude: 20, maxlatitude: 40, minlongitude: 58, maxlongitude: 82 };
  const AIR_STALE_MS = 3 * 3600e3;   // model time older than this is stale

  // US EPA AQI categories
  const BANDS = [[50, 'Good', '#22c55e'], [100, 'Moderate', '#eab308'], [150, 'Unhealthy for sensitive groups', '#f97316'],
    [200, 'Unhealthy', '#ef4444'], [300, 'Very unhealthy', '#a855f7'], [Infinity, 'Hazardous', '#9f1239']];
  function category(aqi) {
    if (aqi === null || aqi === undefined || Number.isNaN(aqi)) return { label: 'Unavailable', color: '#64748b', unhealthy: false };
    const [, label, color] = BANDS.find((b) => aqi <= b[0]);
    return { label, color, unhealthy: aqi > 100 };
  }
  const pkTime = (s) => Date.parse(s + ':00+05:00');   // Open-Meteo local time string
  const fmtTime = (ms) => new Date(ms).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Karachi' }) + ' PKT';
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const store = {
    get(k) { try { return JSON.parse(localStorage.getItem('su-geo-' + k)); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem('su-geo-' + k, JSON.stringify(v)); } catch (e) {} }
  };
  /* Fetch JSON; reuse a copy younger than ttl; on failure fall back to the last good copy, marked as failed. */
  async function cached(key, url, ttl, valid) {
    const old = store.get(key);
    if (old && old.url === url && Date.now() - old.at < ttl) return { data: old.data, at: old.at, failed: false };
    try {
      const r = await fetch(url, { cache: 'no-cache', signal: AbortSignal.timeout ? AbortSignal.timeout(20000) : undefined });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const data = await r.json();
      if (!valid(data)) throw new Error('Unexpected response');
      store.set(key, { url, at: Date.now(), data });
      return { data, at: Date.now(), failed: false };
    } catch (e) {
      console.warn(key, e);
      if (old && Date.now() - old.at < 48 * 3600e3) return { data: old.data, at: old.at, failed: true };
      throw e;
    }
  }

  async function air({ history = false } = {}) {
    const p = { latitude: CITIES.map((c) => c.lat).join(','), longitude: CITIES.map((c) => c.lon).join(','),
      current: 'us_aqi,pm2_5', domains: 'cams_global', timezone: 'Asia/Karachi' };
    if (history) Object.assign(p, { hourly: 'pm2_5', past_days: 7, forecast_days: 3 });
    const res = await cached(history ? 'air-full' : 'air-now', `${AIR_URL}?${new URLSearchParams(p)}`, 15 * 60e3,
      (d) => Array.isArray(d) && d.length === CITIES.length);
    const cities = CITIES.map((c, i) => {
      const cur = res.data[i].current || {};
      const time = cur.time ? pkTime(cur.time) : null;
      return { ...c, aqi: cur.us_aqi ?? null, pm: cur.pm2_5 ?? null, time, hourly: res.data[i].hourly };
    });
    const newest = Math.max(0, ...cities.map((c) => c.time || 0));
    return { cities, fetched: res.at, measured: newest || null, failed: res.failed, stale: res.failed || !newest || Date.now() - newest > AIR_STALE_MS };
  }

  /* start / end are yyyy-mm-dd (UTC); region is 'pk' or 'global'. */
  async function quakes({ region = 'pk', minmag = 4, start, end, limit = 1500 } = {}) {
    const p = { format: 'geojson', orderby: 'time', limit, minmagnitude: minmag, eventtype: 'earthquake',
      starttime: start || new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10), ...(region === 'pk' ? REGION : {}) };
    if (end) p.endtime = end + 'T23:59:59';
    const res = await cached(`quakes-${region}`, `${QUAKE_URL}?${new URLSearchParams(p)}`, 5 * 60e3, (d) => Array.isArray(d.features));
    const events = res.data.features.map((f) => ({
      id: f.id, mag: f.properties.mag, place: f.properties.place || 'Location not given', time: f.properties.time,
      url: /^https:\/\/earthquake\.usgs\.gov\//.test(f.properties.url) ? f.properties.url : 'https://earthquake.usgs.gov/',
      lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1], depth: f.geometry.coordinates[2]
    }));
    return { events, fetched: res.at, failed: res.failed, stale: res.failed, truncated: events.length >= limit };
  }

  function baseMap(el, center, zoom) {
    const L = root.L;
    const map = L.map(el, { scrollWheelZoom: false, worldCopyJump: true }).setView(center, zoom);
    const std = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, className: 'osm-tiles', attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' }).addTo(map);
    const sat = L.tileLayer('https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2020_3857/default/g/{z}/{y}/{x}.jpg', { maxZoom: 15, attribution: '<a href="https://s2maps.eu">Sentinel-2 cloudless 2020</a> by EOX (modified Copernicus Sentinel data), CC BY-NC-SA 4.0' });
    L.control.layers({ Standard: std, Satellite: sat }).addTo(map);
    L.control.scale({ imperial: false }).addTo(map);
    return map;
  }

  const api = { CITIES, category, air, quakes, baseMap, fmtTime, esc };
  if (typeof module !== 'undefined') module.exports = api; else root.Geo = api;
})(typeof window !== 'undefined' ? window : globalThis);
