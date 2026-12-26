/* Earthquake monitor. Recent events: USGS catalogue API. Long-term record: data/dash/quakes.json snapshot. */
(function () {
  'use strict';
  const { quakes, baseMap, fmtTime, esc } = window.Geo;
  const $ = (id) => document.getElementById(id);
  const region = $('region'), mag = $('mag'), from = $('from'), to = $('to');
  const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
  to.value = iso(Date.now()); from.value = iso(Date.now() - 30 * 864e5);
  to.max = from.max = to.value;
  const map = baseMap('map', [30, 69], 4), layer = L.layerGroup().addTo(map);
  const color = (d) => (d < 70 ? '#ef4444' : d < 300 ? '#f59e0b' : '#3b82f6');
  let ticket = 0, lastRegion = null;
  function status(text, kind) { const el = $('status'); el.textContent = text; el.dataset.kind = kind; }
  const card = (label, e) => `<div class="hot"><span>${label}</span><b>M ${e.mag.toFixed(1)}</b><span><a href="${esc(e.url)}">${esc(e.place)}</a><br>${fmtTime(e.time)} · ${Math.round(e.depth)} km deep</span></div>`;

  function render(r) {
    const ev = r.events;
    layer.clearLayers();
    [...ev].reverse().forEach((e) => L.circleMarker([e.lat, e.lon], { radius: Math.max(3, Math.pow(1.8, e.mag - 4) * 4), color: color(e.depth), weight: 1.5, fillColor: color(e.depth), fillOpacity: .35 })
      .bindPopup(`<strong>M ${e.mag.toFixed(1)}</strong><br>${esc(e.place)}<br>${fmtTime(e.time)}<br>Depth ${Math.round(e.depth)} km<br><a href="${esc(e.url)}">USGS event report</a>`).addTo(layer));
    if (region.value !== lastRegion) { map.setView(region.value === 'pk' ? [30, 69] : [20, 40], region.value === 'pk' ? 4 : 1); lastRegion = region.value; }
    if (!ev.length) {
      $('stats').innerHTML = '<div><b>No events</b><span>Nothing matches these filters. Widen the dates or lower the magnitude.</span></div>';
      $('list-body').innerHTML = '<tr><td colspan="5">No events match these filters.</td></tr>';
    } else {
      const largest = ev.reduce((a, b) => (b.mag > a.mag ? b : a));
      $('stats').innerHTML = card('Latest in selection', ev[0]) + card('Largest in selection', largest) + `<div><span>Events</span><b>${ev.length}${r.truncated ? '+' : ''}</b><span>M ${(+mag.value).toFixed(1)} and above</span></div>`;
      $('list-body').innerHTML = ev.slice(0, 100).map((e) => `<tr><td>${fmtTime(e.time)}</td><td><b class="${e.mag >= 5.5 ? 'sig' : ''}">${e.mag.toFixed(1)}</b></td><td>${Math.round(e.depth)}</td><th scope="row">${esc(e.place)}</th><td><a href="${esc(e.url)}">Report<span class="sr-only"> for M ${e.mag.toFixed(1)} ${esc(e.place)}</span></a></td></tr>`).join('');
    }
    status(r.failed ? `Could not refresh. Showing a saved copy from ${fmtTime(r.fetched)} (stale).` : `Source: USGS. Checked ${fmtTime(r.fetched)}.${r.truncated ? ' Only the newest 1,500 events are shown.' : ''}`, r.failed ? 'stale' : 'ok');
  }

  async function load() {
    const mine = ++ticket;
    $('magv').textContent = (+mag.value).toFixed(1);
    if (!from.value || !to.value || from.value > to.value) { status('Choose a start date that is on or before the end date.', 'error'); return; }
    status('Loading events…', 'loading');
    try {
      const r = await quakes({ region: region.value, minmag: +mag.value, start: from.value, end: to.value });
      if (mine === ticket) render(r);
    } catch (e) {
      if (mine !== ticket) return;
      layer.clearLayers();
      status('The USGS feed is unavailable right now. Try Refresh later.', 'error');
      $('stats').innerHTML = '<div><b>Unavailable</b><span>No event data could be loaded.</span></div>';
      $('list-body').innerHTML = '<tr><td colspan="5">Event data unavailable.</td></tr>';
    }
  }
  region.addEventListener('change', () => { mag.value = region.value === 'global' ? 4.5 : 4; load(); });
  [mag, from, to].forEach((el) => el.addEventListener('change', load));
  mag.addEventListener('input', () => { $('magv').textContent = (+mag.value).toFixed(1); });
  $('refresh').addEventListener('click', load);
  load();
  setInterval(() => { if (!document.hidden && to.value === iso(Date.now())) load(); }, 10 * 60e3);

  fetch('../data/dash/quakes.json', { cache: 'no-cache' }).then((r) => r.json()).then((d) => {
    const years = []; for (let y = 2000; y <= d.year; y++) years.push(y);
    new Chart($('per-year'), { type: 'bar', data: { labels: years, datasets: [{ label: 'M4.5+ earthquakes per year', data: years.map((y) => d.events.filter((e) => +e[0].slice(0, 4) === y).length), backgroundColor: '#14b8a6' }] }, options: { maintainAspectRatio: false } });
    const bins = [0, 0, 0, 0, 0, 0]; d.events.forEach((e) => bins[Math.min(5, Math.floor((e[4] - 4.5) * 2 + 1e-6))]++);
    new Chart($('mags'), { type: 'bar', data: { labels: ['4.5–4.9', '5.0–5.4', '5.5–5.9', '6.0–6.4', '6.5–6.9', '7.0+'], datasets: [{ label: `By magnitude, 2000–${d.year} (log scale)`, data: bins, backgroundColor: '#d4af37' }] }, options: { maintainAspectRatio: false, scales: { y: { type: 'logarithmic', min: .8 } } } });
  }).catch(() => { $('hist-note').textContent = 'The long-term record could not be loaded.'; });
})();
