/* Pakistan air quality monitor. Live: Open-Meteo (CAMS model). History: data/dash/air.json snapshot. */
(function () {
  'use strict';
  const { CITIES, category, air, baseMap, fmtTime } = window.Geo;
  const $ = (id) => document.getElementById(id);
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const select = $('city'), search = $('search');
  select.innerHTML = CITIES.map((c) => `<option>${c.name}</option>`).join('');
  const map = baseMap('map', [30.2, 69.8], 5), markers = L.layerGroup().addTo(map);
  let live = null, history = null, liveChart = null, histChart = null;

  const num = (v, unit = '') => (v === null ? 'Unavailable' : v + unit);
  function status(text, kind) { const el = $('status'); el.textContent = text; el.dataset.kind = kind; }

  function table() {
    if (!live) return;
    const q = search.value.trim().toLowerCase();
    const rows = [...live.cities].sort((a, b) => (b.aqi ?? -1) - (a.aqi ?? -1)).map((c, i) => ({ ...c, rank: i + 1 })).filter((c) => c.name.toLowerCase().includes(q));
    $('rank-body').innerHTML = rows.length ? rows.map((c) => { const k = category(c.aqi); return `<tr><td>${c.aqi === null ? '–' : c.rank}</td><th scope="row"><button type="button" class="linkish" data-city="${c.name}">${c.name}</button></th><td><i class="t-dot" style="--c:${k.color}"></i> ${num(c.aqi)}</td><td>${k.label}</td><td>${num(c.pm)}</td><td>${c.time ? fmtTime(c.time) : '–'}</td></tr>`; }).join('')
      : '<tr><td colspan="6">No city matches that search.</td></tr>';
  }
  function cityCharts() {
    const name = select.value;
    if (live) {
      const c = live.cities.find((x) => x.name === name), h = c.hourly;
      if (h) {
        const now = c.time || Date.now(), t = h.time.map((s) => Date.parse(s + ':00+05:00'));
        const data = { labels: t.map((ms) => fmtTime(ms).replace(' PKT', '')), datasets: [
          { label: `${name}: last 7 days`, data: h.pm2_5.map((v, i) => (t[i] <= now ? v : null)), borderColor: '#14b8a6', backgroundColor: '#14b8a6', pointRadius: 0 },
          { label: 'Forecast', data: h.pm2_5.map((v, i) => (t[i] >= now ? v : null)), borderColor: '#d4af37', backgroundColor: '#d4af37', borderDash: [6, 4], pointRadius: 0 }] };
        if (liveChart) { liveChart.data = data; liveChart.update(); }
        else liveChart = new Chart($('live-line'), { type: 'line', data, options: { maintainAspectRatio: false, interaction: { mode: 'index', intersect: false }, scales: { x: { ticks: { maxTicksLimit: 8 } }, y: { beginAtZero: true, title: { display: true, text: 'PM2.5 µg/m³' } } } } });
      }
    }
    if (history) {
      // Rawalpindi falls in the same ~40 km model cell as Islamabad
      const src = name === 'Rawalpindi' ? 'Islamabad' : name, c = history.cities.find((x) => x.name === src);
      const months = Object.keys(c.months);
      const data = { labels: months.map((m) => `${MONTHS[+m.slice(5) - 1]} ${m.slice(2, 4)}`), datasets: [{ label: `${name}: monthly mean PM2.5 (µg/m³)${src !== name ? ', Islamabad model cell' : ''}`, data: months.map((m) => c.months[m]), backgroundColor: '#38bdf8' }] };
      if (histChart) { histChart.data = data; histChart.update(); }
      else histChart = new Chart($('hist'), { type: 'bar', data, options: { maintainAspectRatio: false, scales: { y: { beginAtZero: true } } } });
    }
  }
  function pick(name) { select.value = name; cityCharts(); }

  function render() {
    const have = live.cities.filter((c) => c.aqi !== null).sort((a, b) => b.aqi - a.aqi);
    const top = have[0];
    markers.clearLayers();
    live.cities.forEach((c) => {
      const k = category(c.aqi);
      L.circleMarker([c.lat, c.lon], { radius: top && c.name === top.name ? 13 : 8, color: top && c.name === top.name ? '#d4af37' : '#0f172a', weight: top && c.name === top.name ? 4 : 1, fillColor: k.color, fillOpacity: .92 })
        .bindPopup(`<strong>${c.name}</strong><br>US AQI ${num(c.aqi)} · ${k.label}<br>PM2.5 ${num(c.pm, ' µg/m³')}<br>${c.time ? fmtTime(c.time) : ''}<br><em>Modelled estimate</em>`)
        .on('click', () => pick(c.name)).addTo(markers);
    });
    $('stats').innerHTML = top
      ? `<div class="hot"><span>Highest of monitored cities</span><b>${top.name}</b><span>US AQI ${top.aqi} · ${category(top.aqi).label}</span></div>
         <div><span>Cities above AQI 100</span><b>${have.filter((c) => c.aqi > 100).length} of ${have.length}</b><span>unhealthy for some or all</span></div>
         <div><span>Model time</span><b>${fmtTime(live.measured)}</b><span>Page checked ${fmtTime(live.fetched)}</span></div>`
      : '<div><b>No readings</b><span>The provider returned no values.</span></div>';
    status(live.failed ? `Could not refresh. Showing the last copy from ${fmtTime(live.fetched)} (stale).` : live.stale ? 'These values are more than 3 hours old (stale).' : 'Live: modelled estimates, not ground-monitor measurements.', live.stale ? 'stale' : 'ok');
    table(); cityCharts();
  }

  async function load() {
    status('Loading live readings…', 'loading');
    try { live = await air({ history: true }); render(); }
    catch (e) {
      status('Live readings are unavailable. The historical chart below still works.', 'error');
      if (!live) { $('stats').innerHTML = '<div><b>Unavailable</b><span>No live data. Try Refresh later.</span></div>'; $('rank-body').innerHTML = '<tr><td colspan="6">Live readings unavailable.</td></tr>'; }
    }
  }
  select.addEventListener('change', cityCharts);
  search.addEventListener('input', table);
  $('refresh').addEventListener('click', load);
  $('rank-body').addEventListener('click', (e) => { const b = e.target.closest('[data-city]'); if (b) pick(b.dataset.city); });
  fetch('../data/dash/air.json', { cache: 'no-cache' }).then((r) => r.json()).then((d) => { history = d; cityCharts(); }).catch(() => { $('hist-note').textContent = 'The historical data could not be loaded.'; });
  load();
  setInterval(() => { if (!document.hidden) load(); }, 30 * 60e3);
})();
